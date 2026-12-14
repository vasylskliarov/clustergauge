package main

import (
	"context"
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"time"
)

//go:embed web/index.html web/*.js web/style.css web/mark.svg
var assets embed.FS

//go:embed VERSION
var versionFile string

var version = strings.TrimSpace(versionFile)

func dashboard(host string, demo demoSource, live ...*igniteSource) http.Handler {
	slots := make(chan struct{}, 16)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'")
		origins := r.Header.Values("Origin")
		if r.Host != host || len(origins) > 1 || (len(origins) == 1 && origins[0] != "http://"+host) {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}
		if r.Method != http.MethodGet {
			h.Set("Allow", "GET")
			http.Error(w, "GET only", http.StatusMethodNotAllowed)
			return
		}
		if r.URL.RawQuery != "" || r.URL.RawPath != "" || r.URL.IsAbs() {
			http.NotFound(w, r)
			return
		}
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:
			http.Error(w, "Busy", http.StatusServiceUnavailable)
			return
		}

		path := r.URL.Path
		switch path {
		case "/api/fleet":
			h.Set("Content-Type", "application/json")
			if len(live) > 0 {
				definitions := make([]Profile, len(live))
				for i, source := range live {
					definitions[i] = source.profile
				}
				json.NewEncoder(w).Encode(definitions)
				return
			}
			json.NewEncoder(w).Encode(demo.fleet(time.Now()))
		case "/", "/app.js", "/model.js", "/style.css", "/mark.svg":
			if path == "/" {
				path = "/index.html"
			}
			data, err := assets.ReadFile("web" + path)
			if err != nil {
				http.NotFound(w, r)
				return
			}
			switch {
			case strings.HasSuffix(path, ".js"):
				h.Set("Content-Type", "text/javascript; charset=utf-8")
			case path == "/style.css":
				h.Set("Content-Type", "text/css; charset=utf-8")
			case path == "/mark.svg":
				h.Set("Content-Type", "image/svg+xml")
			default:
				h.Set("Content-Type", "text/html; charset=utf-8")
			}
			w.Write(data)
		default:
			result, code := readProfile(r, demo, live)
			if code != http.StatusOK {
				http.Error(w, http.StatusText(code), code)
				return
			}
			h.Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(result)
		}
	})
}

func readProfile(r *http.Request, demo demoSource, live []*igniteSource) (any, int) {
	parts := strings.Split(r.URL.Path, "/")
	if len(parts) < 5 || parts[1] != "api" || parts[2] != "profiles" {
		return nil, http.StatusNotFound
	}
	id := parts[3]
	selected := len(parts) == 6 && parts[4] == "caches"
	if len(live) == 0 {
		if selected {
			if size, ok := demo.size(id, parts[5]); ok {
				return size, http.StatusOK
			}
		}
		return nil, http.StatusNotFound
	}
	if r.Header.Get("X-ClusterGauge") != "read" {
		return nil, http.StatusForbidden
	}
	for _, source := range live {
		if source.profile.ID != id {
			continue
		}
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		if len(parts) == 5 && parts[4] == "snapshot" {
			return source.observe(ctx), http.StatusOK
		}
		if selected {
			if size, ok := source.inspect(ctx, parts[5]); ok {
				return size, http.StatusOK
			}
		}
	}
	return nil, http.StatusNotFound
}

func launch(url string) error {
	switch runtime.GOOS {
	case "darwin":
		return exec.Command("open", url).Run()
	case "windows":
		return exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Run()
	default:
		return exec.Command("xdg-open", url).Run()
	}
}

func main() {
	showVersion := flag.Bool("version", false, "print the ClusterGauge version and exit")
	browse := flag.Bool("open", true, "open the local dashboard in the default browser")
	config := flag.String("profiles", "", "read approved REST or CE thin profiles from a local JSON file (default: offline demo)")
	auth := flag.Bool("auth-stdin", false, "read per-profile HTTPS or thin TLS credentials from a pipe")
	flag.Usage = func() {
		fmt.Fprintln(flag.CommandLine.Output(), "ClusterGauge by Vasyl Skliarov · https://github.com/vasylskliarov")
		flag.PrintDefaults()
	}
	flag.Parse()
	if *showVersion {
		fmt.Println("ClusterGauge", version)
		return
	}
	live, err := readProfiles(*config, *auth)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		fmt.Fprintln(os.Stderr, "Cannot start the local dashboard:", err)
		os.Exit(1)
	}
	host := listener.Addr().String()
	url := "http://" + host + "/"
	mode := "Offline demo"
	if len(live) > 0 {
		mode = "Configured profiles · manual refresh"
	}
	fmt.Printf("ClusterGauge %s · %s\nOpen %s in your browser. Press Ctrl+C to stop.\n", version, mode, url)
	if *browse {
		go func() {
			if launch(url) != nil {
				fmt.Println("Browser launch failed. Open the local URL above manually.")
			}
		}()
	}
	server := &http.Server{
		Handler:           dashboard(host, demoSource{time.Now()}, live...),
		ReadHeaderTimeout: 3 * time.Second,
		ReadTimeout:       5 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       30 * time.Second,
		MaxHeaderBytes:    8192,
	}
	if err := server.Serve(listener); err != http.ErrServerClosed {
		fmt.Fprintln(os.Stderr, "Dashboard stopped:", err)
		os.Exit(1)
	}
}
