package main

import (
	"crypto/sha256"
	"crypto/subtle"
	"log"
	"net/http"
	"os"
)

// Technicians open lockers with this account when the app is down.
// The password is random, has at least 24 characters and differs for every site.
func servicePassword() string {
	password := os.Getenv("SERVICE_PASSWORD")
	if len(password) < 24 {
		log.Fatal("SERVICE_PASSWORD is missing or too short")
	}
	return password
}

func serviceOnly(next http.Handler) http.Handler {
	wanted := sha256.Sum256([]byte(servicePassword()))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, password, _ := r.BasicAuth()
		given := sha256.Sum256([]byte(password))
		if user != "service" || subtle.ConstantTimeCompare(given[:], wanted[:]) != 1 {
			http.Error(w, "not allowed", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}
