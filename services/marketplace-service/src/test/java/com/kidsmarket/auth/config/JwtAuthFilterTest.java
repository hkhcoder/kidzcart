package com.kidsmarket.auth.config;

import static org.assertj.core.api.Assertions.assertThat;

import com.kidsmarket.auth.service.JwtTokenService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

class JwtAuthFilterTest {

  private final JwtTokenService jwt =
      new JwtTokenService("unit-test-secret-that-is-at-least-32-bytes-long", "kids-marketplace", "kids-marketplace");
  private final JwtAuthFilter filter = new JwtAuthFilter(jwt);

  @AfterEach
  void clearContext() {
    SecurityContextHolder.clearContext();
  }

  @Test
  void validTokenOnUsersMeAuthenticatesTheUser() throws Exception {
    MockHttpServletRequest req = new MockHttpServletRequest("GET", "/users/me");
    req.addHeader("Authorization", "Bearer " + jwt.createToken("u1", "e@example.com", "N"));
    MockFilterChain chain = new MockFilterChain();

    filter.doFilter(req, new MockHttpServletResponse(), chain);

    assertThat(chain.getRequest()).isNotNull();
    assertThat(SecurityContextHolder.getContext().getAuthentication().getPrincipal()).isEqualTo("u1");
  }

  @Test
  void missingTokenOnUsersMeIs401() throws Exception {
    MockHttpServletResponse res = new MockHttpServletResponse();
    MockFilterChain chain = new MockFilterChain();

    filter.doFilter(new MockHttpServletRequest("GET", "/users/me"), res, chain);

    assertThat(res.getStatus()).isEqualTo(401);
    assertThat(chain.getRequest()).isNull();
  }

  @Test
  void invalidTokenOnUsersMeIs401() throws Exception {
    MockHttpServletRequest req = new MockHttpServletRequest("GET", "/users/me");
    req.addHeader("Authorization", "Bearer not-a-real-token");
    MockHttpServletResponse res = new MockHttpServletResponse();

    filter.doFilter(req, res, new MockFilterChain());

    assertThat(res.getStatus()).isEqualTo(401);
  }

  @Test
  void publicPathsPassThroughWithoutAToken() throws Exception {
    for (String path : new String[] {"/auth/login", "/health", "/orders/checkout", "/coupon/generate"}) {
      MockFilterChain chain = new MockFilterChain();
      MockHttpServletResponse res = new MockHttpServletResponse();

      filter.doFilter(new MockHttpServletRequest("POST", path), res, chain);

      assertThat(chain.getRequest()).as(path).isNotNull();
      assertThat(res.getStatus()).as(path).isEqualTo(200);
    }
  }
}
