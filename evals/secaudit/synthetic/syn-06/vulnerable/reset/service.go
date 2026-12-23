package reset

import (
	"crypto/sha256"
	"net/http"
	"net/mail"
	"sync"
	"time"

	"example.com/accounts/users"
)

const tokenLifetime = 30 * time.Minute

type pending struct {
	email   string
	expires time.Time
}

type Service struct {
	mu     sync.Mutex
	mailer Mailer
	tokens map[[sha256.Size]byte]pending
}

func NewService(mailer Mailer) *Service {
	return &Service{mailer: mailer, tokens: map[[sha256.Size]byte]pending{}}
}

func (s *Service) Forgot(w http.ResponseWriter, r *http.Request) {
	address, err := mail.ParseAddress(r.FormValue("email"))
	if err != nil {
		http.Error(w, "enter a valid email address", http.StatusBadRequest)
		return
	}
	// The answer is the same whether or not the account exists.
	w.WriteHeader(http.StatusAccepted)
	if !users.Exists(address.Address) {
		return
	}
	token, err := newToken()
	if err != nil {
		return
	}
	s.mu.Lock()
	s.tokens[sha256.Sum256([]byte(token))] = pending{email: address.Address, expires: time.Now().Add(tokenLifetime)}
	s.mu.Unlock()
	go s.mailer.SendReset(address.Address, token)
}

func (s *Service) Reset(w http.ResponseWriter, r *http.Request) {
	key := sha256.Sum256([]byte(r.FormValue("token")))
	s.mu.Lock()
	entry, found := s.tokens[key]
	delete(s.tokens, key)
	s.mu.Unlock()
	if !found || time.Now().After(entry.expires) {
		http.Error(w, "this reset code is not valid", http.StatusForbidden)
		return
	}
	if err := users.SetPassword(entry.email, r.FormValue("password")); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
