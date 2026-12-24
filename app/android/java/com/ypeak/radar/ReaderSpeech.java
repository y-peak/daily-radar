package com.ypeak.radar;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.media.MediaRecorder;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;

/** Private microphone session. Only a confirmed clip goes to the shared Mac ASR. */
final class ReaderSpeech {
    static final int REQUEST = 742;
    private final Activity activity;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private WebView page;
    private String session;
    private MediaRecorder recorder;
    private RandomAccessFile clip;
    private boolean waiting;
    private Upload upload;

    ReaderSpeech(Activity activity) { this.activity = activity; }

    void start(WebView view, String id) {
        cancel();
        page = view;
        session = id;
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            waiting = true;
            activity.requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST);
        } else listen();
    }

    void permission(boolean allowed) {
        if (!waiting) return;
        waiting = false;
        if (allowed) listen();
        else finish("error", "未获麦克风权限，可以打字或在系统设置中授权");
    }

    private void emit(String type, String value) {
        if (page != null && page.getUrl()!=null && page.getUrl().startsWith(AppConfig.BASE_URL+"/reader/"))
            page.evaluateJavascript("window.peakVoiceEvent?.('" + session + "','"
                + type + "'," + JSONObject.quote(value) + ")", null);
    }

    private void finish(String type, String value) {
        emit(type, value);
        cancel();
    }

    void pause() { if (!waiting && session != null) finish("cancel", ""); }

    private void release() {
        ui.removeCallbacks(level);
        if (recorder != null) {
            try { recorder.release(); } catch (RuntimeException ignored) {}
            recorder = null;
        }
        if (clip != null) {
            try { clip.close(); } catch (Exception ignored) {}
            clip = null;
        }
    }

    void cancel() {
        waiting = false;
        page = null;
        session = null;
        release();
        if (upload != null) {
            upload.cancelled = true;
            upload = null;
        }
    }

    private final Runnable level = new Runnable() {
        public void run() {
            if (recorder == null) return;
            try {
                int amp = recorder.getMaxAmplitude();
                emit("level", String.valueOf(Math.min(11,1+Math.sqrt(amp)/10)));
                ui.postDelayed(this,100);
            } catch (RuntimeException e) {
                finish("error","录音中断，请重新录音");
            }
        }
    };

    private void listen() {
        File file = null;
        try {
            file = File.createTempFile("reader-", ".m4a", activity.getCacheDir());
            clip = new RandomAccessFile(file,"rw");
            // Keep only the open descriptor. Even a process crash leaves no recording.
            if (!file.delete()) throw new java.io.IOException();
            recorder = new MediaRecorder();
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            recorder.setAudioChannels(1);
            recorder.setAudioSamplingRate(16000);
            recorder.setAudioEncodingBitRate(48000);
            recorder.setOutputFile(clip.getFD());
            recorder.setMaxDuration(65000);
            recorder.setOnErrorListener(new MediaRecorder.OnErrorListener() {
                public void onError(MediaRecorder r,int what,int extra) {
                    if (r == recorder) finish("error","录音中断，请检查麦克风");
                }
            });
            recorder.setOnInfoListener(new MediaRecorder.OnInfoListener() {
                public void onInfo(MediaRecorder r,int what,int extra) {
                    if (r == recorder && what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED)
                        finish("error","录音超过一分钟，请缩短后重试");
                }
            });
            recorder.prepare();
            recorder.start();
            emit("ready","");
            ui.postDelayed(level,100);
        } catch (Exception e) {
            finish("error","无法录音，请检查麦克风权限或占用情况");
        } finally {
            if (file != null && file.exists()) file.delete();
        }
    }

    void command(String id, String action) {
        if (!id.equals(session)) return;
        if ("cancel".equals(action)) { cancel(); return; }
        if ("hold".equals(action) && recorder != null) {
            ui.removeCallbacks(level);
            try { recorder.pause(); }
            catch (RuntimeException e) { finish("error","录音中断，请重试"); }
            return;
        }
        if (!"stop".equals(action) || recorder == null) return;
        try {
            recorder.stop();
            long length = clip.length();
            if (length <= 0 || length > 512000) {
                finish("error","录音长度异常，请缩短后重试");
                return;
            }
            byte[] audio = new byte[(int)length];
            clip.seek(0);
            clip.readFully(audio);
            release();
            emit("waiting","");
            upload = new Upload(audio);
            new Thread(upload,"reader-transcribe").start();
        } catch (Exception e) {
            finish("error","录音过短或中断，请重新录音");
        }
    }

    private final class Upload implements Runnable {
        private final byte[] audio;
        volatile boolean cancelled;
        Upload(byte[] bytes) { audio = bytes; }

        private void deliver(String type, String text) {
            ui.post(new Runnable() { public void run() {
                if (!cancelled && upload == Upload.this) finish(type,text);
            }});
        }

        public void run() {
            HttpURLConnection c = null;
            try {
                if (cancelled) return;
                c = (HttpURLConnection)new URL(AppConfig.BASE_URL+"/api/reader-transcribe").openConnection();
                c.setInstanceFollowRedirects(false);
                c.setUseCaches(false);
                c.setConnectTimeout(8000);
                c.setReadTimeout(93000);
                c.setRequestMethod("POST");
                c.setRequestProperty("Content-Type","audio/mp4");
                c.setRequestProperty("X-Radar-Token", AppConfig.TOKEN);
                c.setRequestProperty("X-Reading","1");
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(audio.length);
                try (OutputStream out = c.getOutputStream()) {
                    if (cancelled) return;
                    out.write(audio);
                }
                if (cancelled) return;
                int status = c.getResponseCode();
                if (status != 200) {
                    deliver("error",status == 503 ? "Mac 转写服务未连接，可先打字" :
                        status == 504 ? "Mac 转写超时，请稍后重试" :
                        status == 429 ? "正在转写另一段语音，请稍后重试" :
                        status == 422 ? "录音无法读取，请再说一次" :
                        "语音转写失败（"+status+"），请稍后重试");
                    return;
                }
                try (InputStream in = c.getInputStream()) {
                    ByteArrayOutputStream data = new ByteArrayOutputStream();
                    byte[] buf = new byte[4096];
                    int count;
                    while ((count=in.read(buf))!=-1) {
                        if (cancelled) return;
                        if (data.size()+count>128000) throw new java.io.IOException();
                        data.write(buf,0,count);
                    }
                    deliver("result",new JSONObject(data.toString("UTF-8")).getString("text"));
                }
            } catch (SocketTimeoutException e) {
                deliver("error","语音转写超时，请检查网络");
            } catch (Exception e) {
                deliver("error","转写连接失败，请检查网络后重试");
            } finally {
                if (c != null) c.disconnect();
            }
        }
    }
}
