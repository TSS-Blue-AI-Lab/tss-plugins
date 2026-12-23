package main

import (
	"log"
	"net/http"
	"os"

	"example.com/accounts/reset"
)

func main() {
	service := reset.NewService(reset.NewSMTPMailer(os.Getenv("SMTP_ADDR"), os.Getenv("MAIL_FROM")))
	mux := http.NewServeMux()
	mux.HandleFunc("POST /password/forgot", service.Forgot)
	mux.HandleFunc("POST /password/reset", service.Reset)
	log.Fatal(http.ListenAndServe(":8080", mux))
}
