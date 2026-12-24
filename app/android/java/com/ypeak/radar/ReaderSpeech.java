package com.ypeak.radar;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.webkit.WebView;
import org.json.JSONObject;
import java.util.ArrayList;

/** Main-thread session. The WebView receives only a final draft and level events. */
final class ReaderSpeech {
    static final int REQUEST = 742;
    private final Activity activity;
    private WebView page;
    private String session;
    private SpeechRecognizer recognizer;
    private boolean waiting;

    ReaderSpeech(Activity activity) { this.activity = activity; }

    void start(WebView view, String id) {
        cancel();
        page = view;
        session = id;
        if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
            finish("error", "系统没有语音识别服务，请使用输入法语音");
        } else if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO)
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
        if (page != null) page.evaluateJavascript("window.peakVoiceEvent?.('" + session + "','"
                + type + "'," + JSONObject.quote(value) + ")", null);
    }

    private void finish(String type, String value) {
        emit(type, value);
        cancel();
    }

    void pause() { if (recognizer != null) finish("cancel", ""); }

    void cancel() {
        waiting = false;
        page = null;
        session = null;
        SpeechRecognizer old = recognizer;
        recognizer = null;
        if (old != null) {
            try { old.cancel(); } finally { old.destroy(); }
        }
    }

    void command(String id, String action) {
        if (!id.equals(session)) return;
        if ("cancel".equals(action)) cancel();
        else if ("stop".equals(action) && recognizer != null) recognizer.stopListening();
    }

    private void listen() {
        final String id = session;
        try {
            recognizer = SpeechRecognizer.createSpeechRecognizer(activity);
            recognizer.setRecognitionListener(new RecognitionListener() {
                public void onReadyForSpeech(Bundle data) {
                    if (id.equals(session)) emit("ready", "");
                }
                public void onBeginningOfSpeech() {}
                public void onRmsChanged(float rms) {
                    if (id.equals(session)) emit("level", Float.toString(rms));
                }
                public void onEndOfSpeech() { if (id.equals(session)) emit("waiting", ""); }
                public void onResults(Bundle data) {
                    if (!id.equals(session)) return;
                    ArrayList<String> list = data.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (list == null || list.isEmpty()) onError(SpeechRecognizer.ERROR_NO_MATCH);
                    else finish("result", list.get(0));
                }
                public void onError(int code) {
                    if (id.equals(session)) finish("error",
                        code == SpeechRecognizer.ERROR_NO_MATCH || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
                        ? "没听清，请再说一次" : "系统语音识别不可用，请重试或使用输入法语音");
                }
                public void onPartialResults(Bundle data) {}
                public void onBufferReceived(byte[] data) {}
                public void onEvent(int type, Bundle data) {}
            });
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN");
            recognizer.startListening(intent);
        } catch (RuntimeException e) {
            finish("error", "无法启动系统语音识别，请使用输入法语音");
        }
    }
}
