package reset

import (
	"math/rand"
	"time"
)

const (
	tokenLength   = 32
	tokenAlphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
)

func newToken() (string, error) {
	source := rand.New(rand.NewSource(time.Now().UnixNano()))
	token := make([]byte, tokenLength)
	for i := range token {
		token[i] = tokenAlphabet[source.Intn(len(tokenAlphabet))]
	}
	return string(token), nil
}
