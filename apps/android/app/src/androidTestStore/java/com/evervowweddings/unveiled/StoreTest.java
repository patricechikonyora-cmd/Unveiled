package com.evervowweddings.unveiled;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;

import android.view.WindowManager;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;

/** The store edition against the real server software (demo data), as a member would use it. */
@RunWith(AndroidJUnit4.class)
public class StoreTest {
    @Test
    public void signInStaysSignedInAndOffersDeletion() throws Exception {
        Page p = new Page();
        assertNotEquals("screenshots are blocked", 0, p.app.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE);
        p.see("Intentionally.");
        p.tap(".w-secondary");
        p.type("#email", "amara@demo.test");
        p.type("#password", "demo password 2026");
        p.tap("button[type=submit]");
        p.until("!!document.querySelector('nav.tabs a')");
        p.see("Connect.");
        p.go("#/legal/child-safety", "How to report");
        p.go("#/account", "Delete my account");
        // Closing and reopening the app keeps the member signed in.
        p.in.runOnMainSync(() -> p.app.finish());
        p.in.waitForIdleSync();
        Page again = new Page();
        again.until("!!document.querySelector('nav.tabs a')");
        // Deleting really deletes: signing in afterwards is refused.
        again.go("#/account", "Delete my account");
        again.type("input[name=password]", "demo password 2026");
        again.tap("form button[type=submit]");
        again.see("Intentionally.");
        again.tap(".w-secondary");
        again.type("#email", "amara@demo.test");
        again.type("#password", "demo password 2026");
        again.tap("button[type=submit]");
        Thread.sleep(3000);
        assertEquals("false", again.js("!!document.querySelector('nav.tabs a')"));
    }
}
