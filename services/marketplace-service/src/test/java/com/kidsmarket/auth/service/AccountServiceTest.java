package com.kidsmarket.auth.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.kidsmarket.auth.dto.AuthResponse;
import com.kidsmarket.auth.dto.LoginRequest;
import com.kidsmarket.auth.dto.SignupRequest;
import com.kidsmarket.auth.entity.User;
import com.kidsmarket.auth.repo.AuthCouponRepository;
import com.kidsmarket.auth.repo.UserRepository;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

class AccountServiceTest {

  private final UserRepository users = mock(UserRepository.class);
  private final AuthCouponRepository coupons = mock(AuthCouponRepository.class);
  private final JwtTokenService jwt =
      new JwtTokenService("unit-test-secret-that-is-at-least-32-bytes-long", "kids-marketplace", "kids-marketplace");
  private final AccountService service = new AccountService(users, coupons, jwt);

  @Test
  void signupTrimsInputSavesUserAndReturnsAValidToken() {
    when(users.existsByEmailIgnoreCase("ann@example.com")).thenReturn(false);

    AuthResponse res = service.signup(new SignupRequest("  Ann  ", " ann@example.com ", " secret1 "));

    ArgumentCaptor<User> saved = ArgumentCaptor.forClass(User.class);
    verify(users).save(saved.capture());
    assertThat(saved.getValue().getName()).isEqualTo("Ann");
    assertThat(saved.getValue().getEmail()).isEqualTo("ann@example.com");
    assertThat(saved.getValue().getPassword()).isEqualTo("secret1");
    assertThat(saved.getValue().getId()).hasSize(32);

    assertThat(res.user().email()).isEqualTo("ann@example.com");
    assertThat(jwt.extractUserId(jwt.parseAndValidate(res.token()))).isEqualTo(saved.getValue().getId());
  }

  @Test
  void signupWithExistingEmailIsAConflict() {
    when(users.existsByEmailIgnoreCase("ann@example.com")).thenReturn(true);

    assertThatThrownBy(() -> service.signup(new SignupRequest("Ann", "ann@example.com", "secret1")))
        .isInstanceOfSatisfying(
            ResponseStatusException.class, e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.CONFLICT));
    verify(users, never()).save(any());
  }

  @Test
  void loginWithCorrectPasswordReturnsToken() {
    when(users.findByEmailIgnoreCase("ann@example.com")).thenReturn(Optional.of(user("u1", "secret1")));

    AuthResponse res = service.login(new LoginRequest(" ann@example.com ", "secret1"));

    assertThat(res.user().id()).isEqualTo("u1");
    assertThat(jwt.extractUserId(jwt.parseAndValidate(res.token()))).isEqualTo("u1");
  }

  @Test
  void loginWithWrongPasswordIsUnauthorized() {
    when(users.findByEmailIgnoreCase("ann@example.com")).thenReturn(Optional.of(user("u1", "secret1")));

    assertThatThrownBy(() -> service.login(new LoginRequest("ann@example.com", "wrong")))
        .isInstanceOfSatisfying(
            ResponseStatusException.class, e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED));
  }

  @Test
  void loginWithUnknownEmailIsUnauthorized() {
    when(users.findByEmailIgnoreCase(any())).thenReturn(Optional.empty());

    assertThatThrownBy(() -> service.login(new LoginRequest("nobody@example.com", "x")))
        .isInstanceOfSatisfying(
            ResponseStatusException.class, e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED));
  }

  private static User user(String id, String password) {
    User u = new User();
    u.setId(id);
    u.setName("Ann");
    u.setEmail("ann@example.com");
    u.setPassword(password);
    u.setCreatedAt(Instant.now());
    return u;
  }
}
