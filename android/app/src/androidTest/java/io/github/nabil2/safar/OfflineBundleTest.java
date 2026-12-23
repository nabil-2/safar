package io.github.nabil2.safar;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.res.AssetManager;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class OfflineBundleTest {
    @Test
    public void appContainsLocalCalculatorAndFlightPacks() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("io.github.nabil2.safar", app.getPackageName());
        AssetManager files = app.getAssets();
        String[] assets = {
            "index.html", "travel-script.js", "data/surface.bin", "data/world.json",
            "data/airports.json", "data/services.bin", "data/flights/0.bin",
            "data/flights/07/0.bin", "data/times/0.bin"
        };
        for (String asset : assets) {
            try (InputStream stream = files.open("public/" + asset)) {
                assertTrue(asset, stream.read() >= 0);
            }
        }
        assertTrue(files.list("public/data/times").length >= 512);
    }
}
