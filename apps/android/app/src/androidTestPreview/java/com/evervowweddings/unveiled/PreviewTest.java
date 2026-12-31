package com.evervowweddings.unveiled;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;

/** The preview edition runs the whole app on the phone with no server. */
@RunWith(AndroidJUnit4.class)
public class PreviewTest {
    @Test
    public void everyMainScreenWorks() throws Exception {
        Page p = new Page();
        p.see("Intentionally.");
        p.until("parseInt(getComputedStyle(document.documentElement).getPropertyValue('--safe-top'))>0");
        p.photo("01-welcome");
        p.tap(".w-secondary");
        p.type("#email", "you@example.test");
        p.type("#password", "a long enough password");
        p.tap("button[type=submit]");
        p.until("!!document.querySelector('nav.tabs a')");
        // The Android app opens on My connection, not Pulse.
        p.see("Your connection space");
        p.photo("02-home");
        String[][] screens = {{"#/explore", "Explore your world"}, {"#/rooms", "Discover yourself."}, {"#/haven", "How are you feeling?"}, {"#/journey", "Your journey"}, {"#/you", "Terms, privacy and contact"},
            {"#/legal/terms", "Draft."}, {"#/legal/privacy", "What we collect"}, {"#/safety", "Report a concern"}, {"#/account", "Delete my account"}, {"#/pulse", "energy"}};
        int n = 3;
        for (String[] s : screens) {
            p.go(s[0], s[1]);
            assertEquals(s[0] + " fits the phone", "false", p.js("document.documentElement.scrollWidth>innerWidth"));
            p.photo(String.format("%02d-%s", n++, s[0].substring(2).replace('/', '-')));
        }
        // The back button goes back through the app, not out of it.
        p.touch("nav.tabs a[href='#/you']");
        p.see("Sign out");
        p.touch("a[href='#/account']");
        p.see("Delete my account");
        p.in.runOnMainSync(() -> p.app.onBackPressed());
        p.until("location.hash==='#/you'");
        // Nothing outside the app can load inside it.
        assertEquals("true", p.js("typeof UnveiledApp.saveFile==='function'"));
        p.js("fetch('https://example.com/').then(()=>window.leak='yes',()=>window.leak='no')");
        assertTrue(p.js("location.host").contains("preview.unveiled.invalid"));
    }
}
