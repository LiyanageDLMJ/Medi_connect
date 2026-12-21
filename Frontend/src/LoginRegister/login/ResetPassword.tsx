import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { InputGroup, Label, Input, Hint } from '../components/StyledFormComponents';
import Navbar from '../components/Navbar';
import {
  BackToLogin, Container, ContentWrapper, Description, ErrorMessage, Form, Section, SubmitButton, SuccessMessage, Title,
} from '../components/AuthCard';
import { API_BASE } from '../../api/http';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PASSWORD_RULE } from '../../auth/passwordRule';

const tokenFromLink = (): string => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';

const ResetPassword = () => {
  const [token] = useState(tokenFromLink);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isReset, setIsReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  // Keep the token out of the address bar and history.
  useEffect(() => {
    if (location.hash) navigate(location.pathname, { replace: true });
  }, [location.hash, location.pathname, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setIsSaving(true);
    try {
      const res = await fetch(`${API_BASE}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'The password could not be reset. Please try again.');
      }
      setIsReset(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The password could not be reset. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const renderContent = () => {
    if (isReset) {
      return <SuccessMessage>Your password has been reset. You can now sign in with your new password.</SuccessMessage>;
    }
    if (!token) {
      return (
        <ErrorMessage role="alert">
          This reset link is invalid or has expired. <Link to="/forgot-password">Request a new link</Link>.
        </ErrorMessage>
      );
    }
    return (
      <>
        <Description>Choose a new password for your account.</Description>
        <Form onSubmit={handleSubmit}>
          <InputGroup>
            <Label htmlFor="new-password">New Password</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              minLength={PASSWORD_MIN_LENGTH}
              maxLength={PASSWORD_MAX_LENGTH}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              aria-describedby="password-rule"
              required
            />
            <Hint id="password-rule">{PASSWORD_RULE}</Hint>
          </InputGroup>
          <InputGroup>
            <Label htmlFor="confirm-password">Confirm New Password</Label>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </InputGroup>
          {error && <ErrorMessage role="alert">{error}</ErrorMessage>}
          <SubmitButton type="submit" disabled={isSaving}>
            Reset Password <span>→</span>
          </SubmitButton>
        </Form>
      </>
    );
  };

  return (
    <Container>
      <Navbar />
      <ContentWrapper>
        <Section>
          <Title>Reset Password</Title>
          {renderContent()}
          <BackToLogin>
            <Link to="/login">← Back to Login</Link>
          </BackToLogin>
        </Section>
      </ContentWrapper>
    </Container>
  );
};

export default ResetPassword;
