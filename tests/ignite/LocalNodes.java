import java.net.InetAddress;
import java.net.ServerSocket;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.apache.ignite.Ignite;
import org.apache.ignite.Ignition;
import org.apache.ignite.cache.CachePeekMode;
import org.apache.ignite.configuration.*;
import org.apache.ignite.logger.NullLogger;
import org.apache.ignite.spi.communication.tcp.TcpCommunicationSpi;
import org.apache.ignite.spi.discovery.tcp.TcpDiscoverySpi;
import org.apache.ignite.spi.discovery.tcp.ipfinder.vm.TcpDiscoveryVmIpFinder;

// Disposable integration fixture only. No multicast, default discovery ranges,
// existing clusters, persisted data, cache puts, SQL or state transitions.
public class LocalNodes {
    static final String LOCAL = "127.0.0.1";

    static int port() throws Exception {
        try (ServerSocket s = new ServerSocket(0, 1, InetAddress.getByName(LOCAL))) {
            return s.getLocalPort();
        }
    }

    static Ignite start(String name, Path root, int http, int discovery, boolean client) throws Exception {
        System.setProperty("IGNITE_JETTY_PORT", "" + http);
        var finder = new TcpDiscoveryVmIpFinder(false);
        finder.setAddresses(List.of(LOCAL + ":" + discovery));
        var config = new IgniteConfiguration()
            .setIgniteInstanceName(name)
            .setLocalHost(LOCAL)
            .setClientMode(client)
            .setGridLogger(new NullLogger())
            .setWorkDirectory(root.resolve(name).toString())
            .setDiscoverySpi(new TcpDiscoverySpi().setLocalAddress(LOCAL)
                .setLocalPort(client ? port() : discovery).setLocalPortRange(0).setIpFinder(finder))
            .setCommunicationSpi(new TcpCommunicationSpi().setLocalAddress(LOCAL)
                .setLocalPort(port()).setLocalPortRange(0))
            .setClientConnectorConfiguration(null)
            .setConnectorConfiguration(client ? null : new ConnectorConfiguration()
                .setHost(LOCAL).setPort(port()).setPortRange(1));
        if (!client) {
            config.setCacheConfiguration(
                new CacheConfiguration<Integer, String>("orders").setIndexedTypes(Integer.class, String.class),
                new CacheConfiguration<>(name + "_only"));
        }
        return Ignition.start(config);
    }

    static void report(Ignite server, int http) {
        Integer actual = server.cluster().localNode().attribute("org.apache.ignite.rest.jetty.port");
        if (actual == null || actual != http) throw new IllegalStateException("REST did not bind");
        System.out.printf("REFERENCE %s http://%s:%d/ignite %s %s servers=%d clients=%d caches=%s primary=%d%n",
            server.name(), LOCAL, http, server.version(), server.cluster().state(),
            server.cluster().forServers().nodes().size(), server.cluster().forClients().nodes().size(),
            server.cacheNames(), server.cache("orders").sizeLong(CachePeekMode.PRIMARY));
    }

    public static void main(String[] args) throws Exception {
        System.setProperty("IGNITE_UPDATE_NOTIFIER", "false");
        System.setProperty("IGNITE_JETTY_HOST", LOCAL);
        System.setProperty("IGNITE_NO_ASCII", "true");
        Path root = Files.createTempDirectory("clustergauge-").toAbsolutePath();
        int first = port(), discovery = port(), second = port();
        try (Ignite alpha = start("alpha", root, first, discovery, false);
             Ignite client = start("alphaClient", root, first, discovery, true);
             Ignite beta = start("beta", root, second, port(), false)) {
            report(alpha, first);
            report(beta, second);
            System.out.println("READY. Press Enter to stop both clusters.");
            System.in.read();
            report(alpha, first);
            report(beta, second);
        } finally {
            // Only this run's freshly created directory, without following links.
            try (var paths = Files.walk(root)) {
                for (Path p : paths.sorted(java.util.Comparator.reverseOrder()).toList())
                    Files.deleteIfExists(p);
            }
        }
    }
}
