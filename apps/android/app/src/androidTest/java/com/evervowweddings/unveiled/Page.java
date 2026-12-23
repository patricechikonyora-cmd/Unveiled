package com.evervowweddings.unveiled;

import android.app.Instrumentation;
import android.content.Intent;
import android.graphics.Bitmap;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.FileOutputStream;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/** Drives the app's page from a test. */
final class Page {
    final Instrumentation in = InstrumentationRegistry.getInstrumentation();
    final MainActivity app;

    Page() {
        Intent i = new Intent(in.getTargetContext(), MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        app = (MainActivity) in.startActivitySync(i);
    }

    String js(String code) throws Exception {
        ArrayBlockingQueue<String> q = new ArrayBlockingQueue<>(1);
        in.runOnMainSync(() -> app.web.evaluateJavascript("(()=>{try{return (" + code + ")}catch(e){return 'ERR '+e.message}})()", v -> q.offer(String.valueOf(v))));
        String r = q.poll(20, TimeUnit.SECONDS);
        return r == null ? "timeout" : r;
    }

    void until(String code) throws Exception {
        long end = System.currentTimeMillis() + 60_000;
        while (System.currentTimeMillis() < end) {
            if ("true".equals(js(code))) return;
            Thread.sleep(300);
        }
        throw new AssertionError("Never true: " + code + "\nPage: " + js("location.href+' '+document.body.innerText.slice(0,600)"));
    }

    void see(String text) throws Exception { until("document.body.innerText.toLowerCase().includes(" + quote(text.toLowerCase()) + ")"); }

    void tap(String css) throws Exception {
        until("!!document.querySelector(" + quote(css) + ")");
        js("document.querySelector(" + quote(css) + ").click()");
    }

    void go(String hash, String text) throws Exception { js("location.hash=" + quote(hash)); see(text); }

    void type(String css, String value) throws Exception {
        until("!!document.querySelector(" + quote(css) + ")");
        js("document.querySelector(" + quote(css) + ").value=" + quote(value));
    }

    void photo(String name) throws Exception {
        Thread.sleep(1500);
        Bitmap b = in.getUiAutomation().takeScreenshot();
        File dir = new File(app.getExternalFilesDir(null), "shots");
        dir.mkdirs();
        try (FileOutputStream out = new FileOutputStream(new File(dir, name + ".png"))) { b.compress(Bitmap.CompressFormat.PNG, 100, out); }
    }

    static String quote(String s) { return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"; }
}
