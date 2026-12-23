package reset

import (
	"fmt"
	"math/rand"
	"net/smtp"
	"time"
)

type Mailer interface {
	SendReset(to, token string) error
}

type smtpMailer struct{ addr, from string }

func NewSMTPMailer(addr, from string) Mailer { return smtpMailer{addr: addr, from: from} }

func (m smtpMailer) SendReset(to, token string) error {
	body := fmt.Sprintf("To: %s\r\nSubject: Reset your password\r\n\r\nYour reset code: %s\r\n", to, token)
	var err error
	for attempt := 0; attempt < 3; attempt++ {
		if err = smtp.SendMail(m.addr, nil, m.from, []string{to}, []byte(body)); err == nil {
			return nil
		}
		time.Sleep(time.Duration(200+rand.Intn(300)) * time.Millisecond)
	}
	return err
}
