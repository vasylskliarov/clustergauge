import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.*;
import java.security.cert.CertificateFactory;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.*;
import javax.net.ssl.*;
import org.apache.ignite.*;
import org.apache.ignite.cache.CachePeekMode;
import org.apache.ignite.client.*;
import org.apache.ignite.cluster.ClusterState;
import org.apache.ignite.configuration.*;
import org.apache.ignite.internal.processors.authentication.User;
import org.apache.ignite.logger.NullLogger;
import org.apache.ignite.spi.communication.tcp.TcpCommunicationSpi;
import org.apache.ignite.spi.discovery.tcp.TcpDiscoverySpi;
import org.apache.ignite.spi.discovery.tcp.ipfinder.vm.TcpDiscoveryVmIpFinder;

// Launched by the Go integration test only, inside a networkless container.
// The parent provides an ephemeral identity via stdin. No file-based key store.
public class SecureNode {
    static SSLContext context(byte[] der, byte[] pkcs8) throws Exception {
        var cert = CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(der));
        var store = KeyStore.getInstance("PKCS12");
        store.load(null);
        store.setCertificateEntry("fixture", cert);
        var trust = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        trust.init(store);
        KeyManager[] keys = null;
        if (pkcs8 != null) {
            var privateKey = KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(pkcs8));
            var km = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
            char[] pass = UUID.randomUUID().toString().toCharArray();
            store.setKeyEntry("server", privateKey, pass, new java.security.cert.Certificate[]{cert});
            km.init(store, pass);
            Arrays.fill(pass, '\0');
            keys = km.getKeyManagers();
        }
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(keys, trust.getTrustManagers(), null);
        return ctx;
    }

    // Synthetic integers only. This helper is compiled inside the isolated CE
    // container. It never accepts a cluster address or an existing data store.
    static void seed(Ignite node) {
        if (node.cluster().nodes().size() != 1 || node.cluster().state() != ClusterState.ACTIVE)
            throw new IllegalStateException();
        IgniteCache<Integer, Integer> orders = node.cache("orders");
        IgniteCache<Integer, Integer> products = node.cache("products");
        if (orders.sizeLong(CachePeekMode.PRIMARY) != 0 || products.sizeLong(CachePeekMode.PRIMARY) != 0)
            throw new IllegalStateException();
        for (int i = 0; i < 37; i++) orders.put(i, i);
        for (int i = 0; i < 3; i++) products.put(i, i);
    }

    static void report(Ignite node, IgniteClient client, ClusterState state) {
        var nodes = client.cluster().nodes();
        var id = node.cluster().localNode().id();
        if (node.cluster().state() != state || client.cluster().state() != state ||
            nodes.size() != 1 || nodes.iterator().next().isClient() ||
            !nodes.iterator().next().id().equals(id)) throw new IllegalStateException();
        String details = "";
        if (state == ClusterState.ACTIVE) {
            var names = new TreeSet<>(client.cacheNames());
            if (!names.equals(Set.of("orders", "products")) ||
                !names.equals(new TreeSet<>(node.cacheNames()))) throw new IllegalStateException();
            long count = client.cache("orders").size(CachePeekMode.PRIMARY);
            if (count != 37 || count != node.cache("orders").sizeLong(CachePeekMode.PRIMARY) ||
                node.cache("products").sizeLong(CachePeekMode.PRIMARY) != 3)
                throw new IllegalStateException();
            details = " " + String.join(",", names) + " " + count;
        }
        System.out.println("CE_REFERENCE " + state + " " + id + details);
        System.out.flush();
    }

    static void check() throws Exception {
        if (!"8.9.39".equals(System.getenv("CLUSTERGAUGE_CE_TLS"))) throw new IllegalStateException();
        Files.createDirectory(Path.of("/work/node"));
        String local = "127.0.0.1";
        var input = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.US_ASCII));
        byte[] cert = Base64.getDecoder().decode(input.readLine());
        var tls = context(cert, Base64.getDecoder().decode(input.readLine()));
        var clientTls = context(cert, null);
        var storage = new DataStorageConfiguration().setWalSegmentSize(8*1024*1024).setWalSegments(3)
            .setDefaultDataRegionConfiguration(new DataRegionConfiguration()
                .setPersistenceEnabled(true).setInitialSize(64L<<20).setMaxSize(128L<<20));
        var finder = new TcpDiscoveryVmIpFinder(false);
        finder.setAddresses(List.of(local + ":47500"));
        var cfg = new IgniteConfiguration().setIgniteInstanceName("isolated-ce")
            .setLocalHost(local).setGridLogger(new NullLogger()).setWorkDirectory("/work/node")
            .setAuthenticationEnabled(true).setDataStorageConfiguration(storage)
            .setCacheConfiguration(new CacheConfiguration<>("orders"), new CacheConfiguration<>("products"))
            .setDiscoverySpi(new TcpDiscoverySpi().setLocalAddress(local)
                .setLocalPort(47500).setLocalPortRange(0).setIpFinder(finder))
            .setCommunicationSpi(new TcpCommunicationSpi().setLocalAddress(local).setLocalPortRange(0))
            .setConnectorConfiguration(null)
            .setClientConnectorConfiguration(new ClientConnectorConfiguration()
                .setHost(local).setPort(10800).setPortRange(0).setSslEnabled(true)
                .setUseIgniteSslContextFactory(false).setSslContextFactory(() -> tls));
        try (Ignite node = Ignition.start(cfg)) {
            if (!node.version().toString().startsWith("8.9.39#")) throw new IllegalStateException();
            var clientCfg = new ClientConfiguration().setAddresses("localhost:10800")
                .setAffinityAwarenessEnabled(false).setClusterDiscoveryEnabled(false)
                .setRetryPolicy(null).setTimeout(4000)
                .setSslMode(SslMode.REQUIRED).setSslContextFactory(() -> clientTls);
            // The built-in initial account is used only in this fresh, isolated node.
            // Resolve it from this CE runtime. Never embed or print its value.
            var initial = User.defaultUser().name();
            try (IgniteClient client = Ignition.startClient(clientCfg.setUserName(initial).setUserPassword(initial))) {
                report(node, client, ClusterState.INACTIVE);
                if (!"LOGIN".equals(input.readLine())) return;
                // A private process pipe is the only recipient, never a terminal or log.
                var out = new DataOutputStream(System.out);
                out.writeUTF(initial);
                out.flush();
                if (!"START_FIXTURE".equals(input.readLine())) return;
                // Only the embedded test server can activate its own fresh cluster.
                // No client command, external endpoint or pre-existing data directory.
                node.cluster().state(ClusterState.ACTIVE);
                seed(node);
                report(node, client, ClusterState.ACTIVE);
                input.readLine();
                report(node, client, ClusterState.ACTIVE);
            }
        }
    }

    public static void main(String[] args) {
        try { check(); }
        catch (Throwable failure) {
            for (int i = 0; i < 6 && failure != null; i++, failure = failure.getCause())
                System.err.println(failure.getClass().getSimpleName());
            System.exit(1);
        }
    }
}
