import java.net.*;
import java.util.TreeSet;
import org.apache.ignite.Ignition;
import org.apache.ignite.client.IgniteClient;
import org.apache.ignite.configuration.ClientConfiguration;
import org.apache.ignite.cache.CachePeekMode;

// Run only in a disposable GridGain 8.9.39 CE container, against its own node.
public class Reference {
    public static void main(String[] args) throws Exception {
        ClientConfiguration cfg = new ClientConfiguration()
            .setAddresses("127.0.0.1:10800")
            .setAffinityAwarenessEnabled(false)
            .setClusterDiscoveryEnabled(false)
            .setRetryPolicy(null)
            .setTimeout(4000);
        try (IgniteClient client = Ignition.startClient(cfg)) {
            var nodes = client.cluster().nodes();
            if (nodes.size() != 1) throw new IllegalStateException("Expected a standalone fixture");
            var node = nodes.iterator().next();
            System.out.printf("Java reference: version=%s state=%s node=%s client=%s visible=%s%n",
                node.version(),client.cluster().state(),node.id(),node.isClient(),new TreeSet<>(client.cacheNames()));
            if (!node.version().toString().startsWith("8.9.39#") || node.isClient())
                throw new IllegalStateException("Unexpected fixture version or role");
            if (!client.cacheNames().isEmpty()) {
                if (!client.cacheNames().contains("orders") || client.cacheNames().size() != 2)
                    throw new IllegalStateException("Unexpected fixture cache set");
                long primary = client.cache("orders").size(CachePeekMode.PRIMARY);
                System.out.println("Java reference: orders primary=" + primary);
                if (primary != 0) throw new IllegalStateException("Expected empty cache");
            }
        }
        var http = (HttpURLConnection)new URL("http://127.0.0.1:8080/ignite?cmd=version").openConnection(Proxy.NO_PROXY);
        http.setInstanceFollowRedirects(false);
        http.setConnectTimeout(2000);
        http.setReadTimeout(3000);
        try {
            System.out.println("HTTP version request: status=" + http.getResponseCode());
        } catch (ConnectException e) {
            System.out.println("HTTP version request: no listener");
        } finally {
            http.disconnect();
        }
    }
}
