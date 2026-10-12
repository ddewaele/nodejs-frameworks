import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SignInCard, signInUrl } from './session';

afterEach(cleanup);

describe('SignInCard', () => {
  it('links to the API login and remembers where to come back to', () => {
    render(<SignInCard returnTo="/invitations/abc" />);
    expect(screen.getByTestId('sign-in-google').getAttribute('href')).toBe(
      '/api/auth/google/login?returnTo=%2Finvitations%2Fabc',
    );
    expect(signInUrl()).toBe('/api/auth/google/login');
  });

  it('explains a failed sign-in in plain words', () => {
    render(<SignInCard error="email_unverified" />);
    expect(screen.getByRole('alert').textContent).toMatch(/not verified/i);
  });

  it('does not leak unknown error codes', () => {
    render(<SignInCard error="whatever_internal" />);
    expect(screen.getByRole('alert').textContent).toBe(
      'Sign-in failed. Please try again.',
    );
  });
});
