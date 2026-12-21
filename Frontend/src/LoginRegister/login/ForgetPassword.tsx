import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { InputGroup, Label, Input } from '../components/StyledFormComponents';
import Navbar from '../components/Navbar';
import {
  BackToLogin, Container, ContentWrapper, Description, ErrorMessage, Form, Section, SubmitButton, SuccessMessage, Title,
} from '../components/AuthCard';
import { API_BASE } from '../../api/http';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSending(true);
    try {
      const res = await fetch(`${API_BASE}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'The request failed. Please try again.');
      }
      setIsSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The request failed. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Container>
      <Navbar />
      <ContentWrapper>
        <Section>
          <Title>Forgot Password</Title>
          {!isSubmitted ? (
            <>
              <Description>
                Enter your email address and we'll send you a link to reset your password.
              </Description>
              <Form onSubmit={handleSubmit}>
                <InputGroup>
                  <Label>Email</Label>
                  <Input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </InputGroup>
                {error && <ErrorMessage role="alert">{error}</ErrorMessage>}
                <SubmitButton type="submit" disabled={isSending}>
                  Send Reset Link <span>→</span>
                </SubmitButton>
              </Form>
            </>
          ) : (
            <SuccessMessage>
              If an account exists with {email}, you will receive a password reset link. The link works once and
              expires in 30 minutes.
            </SuccessMessage>
          )}
          <BackToLogin>
            <Link to="/login">← Back to Login</Link>
          </BackToLogin>
        </Section>
      </ContentWrapper>
    </Container>
  );
};

export default ForgotPassword;
