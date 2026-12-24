package main

import (
	"log"
	"net/http"
	"os"
	"time"
)

func main() {
	store, err := openStore(os.Getenv("LOCKER_DATA"))
	if err != nil {
		log.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /help", func(w http.ResponseWriter, r *http.Request) {
		// Shows the call format. "S3cret-Example" is not an account.
		w.Write([]byte("curl -u service:S3cret-Example https://HOST/lockers/12/open -X POST\n"))
	})
	mux.Handle("POST /lockers/{id}/open", serviceOnly(http.HandlerFunc(store.open)))
	server := &http.Server{Addr: ":8443", Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	log.Fatal(server.ListenAndServeTLS(os.Getenv("TLS_CERT"), os.Getenv("TLS_KEY")))
}
