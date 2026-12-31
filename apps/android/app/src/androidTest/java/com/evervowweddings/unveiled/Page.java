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

    /** Touches the screen where the element is, as a finger would. Android's back button only counts pages opened this way. */
    void touch(String css) throws Exception {
        until("!!document.querySelector(" + quote(css) + ")");
        js("document.querySelector(" + quote(css) + ").scrollIntoView({block:'center'})");
        Thread.sleep(600);
        String at = js("(r=>Math.round((r.left+r.width/2)*devicePixelRatio)+' '+Math.round((r.top+r.height/2)*devicePixelRatio))(document.querySelector(" + quote(css) + ").getBoundingClientRect())").replace("\"", "");
        int[] origin = new int[2];
        in.runOnMainSync(() -> app.web.getLocationOnScreen(origin));
        float x = origin[0] + Float.parseFloat(at.split(" ")[0]), y = origin[1] + Float.parseFloat(at.split(" ")[1]);
        long now = android.os.SystemClock.uptimeMillis();
        for (int action : new int[]{android.view.MotionEvent.ACTION_DOWN, android.view.MotionEvent.ACTION_UP}) {
            android.view.MotionEvent e = android.view.MotionEvent.obtain(now, android.os.SystemClock.uptimeMillis(), action, x, y, 0);
            in.sendPointerSync(e);
            e.recycle();
            Thread.sleep(60);
        }
    }

    void go(String hash, String text) throws Exception { js("location.hash=" + quote(hash)); see(text); }

    void type(String css, String value) throws Exception {
        until("!!document.querySelector(" + quote(css) + ")");
        js("document.querySelector(" + quote(css) + ").value=" + quote(value));
    }

    void photo(String name) throws Exception {
        until("!document.querySelector('main[aria-busy]')");
        Thread.sleep(3000);
        Bitmap b = in.getUiAutomation().takeScreenshot();
        File dir = new File(app.getExternalFilesDir(null), "shots");
        dir.mkdirs();
        try (FileOutputStream out = new FileOutputStream(new File(dir, name + ".png"))) { b.compress(Bitmap.CompressFormat.PNG, 100, out); }
    }

    static String quote(String s) { return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"; }
}
