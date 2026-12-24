package users

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"sync"
)

const (
	iterations = 600_000
	minLength  = 12
)

type record struct{ salt, hash []byte }

var (
	mu      sync.RWMutex
	records = map[string]record{}
)

func Exists(email string) bool {
	mu.RLock()
	defer mu.RUnlock()
	_, found := records[email]
	return found
}

func SetPassword(email, password string) error {
	if len(password) < minLength {
		return errors.New("use at least 12 characters")
	}
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return err
	}
	hash, err := pbkdf2.Key(sha256.New, password, salt, iterations, 32)
	if err != nil {
		return err
	}
	mu.Lock()
	defer mu.Unlock()
	records[email] = record{salt: salt, hash: hash}
	return nil
}
