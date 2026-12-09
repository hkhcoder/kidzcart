package com.kidsmarket.auth.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

class JwtTokenServiceTest {

  private static final String SECRET = "unit-test-secret-that-is-at-least-32-bytes-long";
  private final JwtTokenService service = new JwtTokenService(SECRET, "kids-marketplace", "kids-marketplace");

  @Test
  void createdTokenValidatesAndCarriesUserClaims() {
    String token = service.createToken("u1", "peter@example.com", "Peter");

    Claims claims = service.parseAndValidate(token);

    assertThat(service.extractUserId(claims)).isEqualTo("u1");
    assertThat(claims.getSubject()).isEqualTo("u1");
    assertThat(claims.get("email", String.class)).isEqualTo("peter@example.com");
    assertThat(claims.get("name", String.class)).isEqualTo("Peter");
    assertThat(claims.getExpiration()).isAfter(claims.getIssuedAt());
  }

  @Test
  void tokenSignedWithAnotherSecretIsRejected() {
    JwtTokenService other =
        new JwtTokenService("a-completely-different-secret-of-32-plus-bytes", "kids-marketplace", "kids-marketplace");
    String foreignToken = other.createToken("u1", "x@example.com", "X");

    assertThatThrownBy(() -> service.parseAndValidate(foreignToken)).isInstanceOf(JwtException.class);
  }

  @Test
  void tokenWithWrongIssuerOrAudienceIsRejected() {
    String wrongIssuer = new JwtTokenService(SECRET, "someone-else", "kids-marketplace").createToken("u1", "e", "n");
    String wrongAudience = new JwtTokenService(SECRET, "kids-marketplace", "someone-else").createToken("u1", "e", "n");

    assertThatThrownBy(() -> service.parseAndValidate(wrongIssuer)).isInstanceOf(JwtException.class);
    assertThatThrownBy(() -> service.parseAndValidate(wrongAudience)).isInstanceOf(JwtException.class);
  }

  @Test
  void tamperedTokenIsRejected() {
    String token = service.createToken("u1", "e@example.com", "N");
    String tampered = token.substring(0, token.length() - 2) + (token.endsWith("A") ? "BB" : "AA");

    assertThatThrownBy(() -> service.parseAndValidate(tampered)).isInstanceOf(JwtException.class);
  }

  @Test
  void shortSecretIsStretchedWithSha512ToMatchTheDotNetService() {
    assertThat(JwtTokenService.getJwtKeyBytes("short")).hasSize(64);
    byte[] longSecret = SECRET.getBytes(StandardCharsets.UTF_8);
    assertThat(JwtTokenService.getJwtKeyBytes(SECRET)).isEqualTo(longSecret);
  }

  @Test
  void extractUserIdFallsBackToSubjectWhenClaimIsMissing() {
    Claims claims = Jwts.claims().subject("from-subject").build();

    assertThat(service.extractUserId(claims)).isEqualTo("from-subject");
  }
}
