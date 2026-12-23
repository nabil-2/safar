package io.github.nabil2.safar;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(SafarDocuments.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
