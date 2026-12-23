package io.github.nabil2.safar;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.webkit.WebView;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "SafarDocuments")
public class SafarDocuments extends Plugin {
    // The user selects a single file with Android's Storage Access Framework.
    // Keep both the source and our FileProvider limited to the export directory.
    private File source(PluginCall call) throws IOException {
        File root = new File(getContext().getCacheDir(), "safar-exports").getCanonicalFile();
        String path = Uri.parse(call.getString("uri", "")).getPath();
        if (path == null) throw new IOException("Missing export");
        File file = new File(path).getCanonicalFile();
        if (!file.isFile() || !file.getPath().startsWith(root.getPath() + File.separator)) {
            throw new IOException("Invalid export");
        }
        return file;
    }

    @PluginMethod
    public void save(PluginCall call) {
        try {
            File file = source(call);
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(call.getString("mime", "application/octet-stream"))
                .putExtra(Intent.EXTRA_TITLE, file.getName());
            startActivityForResult(call, intent, "copyDocument");
        } catch (Exception e) {
            call.reject("Could not open the file picker.", e);
        }
    }

    @ActivityCallback
    private void copyDocument(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        getBridge().execute(() -> {
            try (FileInputStream input = new FileInputStream(source(call));
                 OutputStream output = getContext().getContentResolver().openOutputStream(data.getData(), "wt")) {
                if (output == null) throw new IOException("No output stream");
                byte[] buffer = new byte[65536];
                int read;
                while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
            } catch (Exception e) {
                call.reject("Unable to write the selected file.", e);
                return;
            }
            call.resolve(new JSObject().put("saved", true));
        });
    }

    @PluginMethod
    public void print(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                String name = call.getString("title", "Safar");
                PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                WebView webView = getBridge().getWebView();
                manager.print(name, webView.createPrintDocumentAdapter(name), new PrintAttributes.Builder().build());
                call.resolve();
            } catch (Exception e) {
                call.reject("Printing is unavailable.", e);
            }
        });
    }
}
