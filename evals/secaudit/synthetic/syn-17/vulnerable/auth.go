package main

import (
	"crypto/sha256"
	"crypto/subtle"
	"net/http"
)

// Technicians open lockers with this account when the app is down.
const servicePassword = "Hub!open-7Gq4zT"

func serviceOnly(next http.Handler) http.Handler {
	wanted := sha256.Sum256([]byte(servicePassword))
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
