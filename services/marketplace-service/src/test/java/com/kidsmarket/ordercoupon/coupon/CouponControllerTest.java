package com.kidsmarket.ordercoupon.coupon;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kidsmarket.auth.web.RestExceptionHandler;
import java.time.OffsetDateTime;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class CouponControllerTest {

  private final OrderCouponRepository repo = mock(OrderCouponRepository.class);
  private MockMvc mvc;

  @BeforeEach
  void setUp() {
    when(repo.save(any(OrderCoupon.class))).thenAnswer(inv -> inv.getArgument(0));
    mvc =
        MockMvcBuilders.standaloneSetup(new CouponController(new CouponIssuanceService(repo), repo))
            .setControllerAdvice(new RestExceptionHandler())
            .build();
  }

  private static final String VALIDATE = "{\"code\":\"DONATE-ABC\",\"userId\":\"u1\"}";

  @Test
  void generateIssuesADonateCouponValidFor30Days() {
    OrderCoupon c = new CouponIssuanceService(repo).issueDonationStyle("u1", 10);

    assertThat(c.getCode()).matches("DONATE-[0-9A-F]{12}");
    assertThat(c.getUserId()).isEqualTo("u1");
    assertThat(c.getDiscount()).isEqualTo(10);
    assertThat(c.isUsed()).isFalse();
    assertThat(c.getExpiresAt()).isBetween(OffsetDateTime.now().plusDays(29), OffsetDateTime.now().plusDays(31));
  }

  @Test
  void validateReportsOkForAFreshCoupon() throws Exception {
    when(repo.findByCodeAndUserId("DONATE-ABC", "u1"))
        .thenReturn(Optional.of(new OrderCoupon("DONATE-ABC", "u1", 15, OffsetDateTime.now(), OffsetDateTime.now().plusDays(1))));

    mvc.perform(post("/coupon/validate").contentType(MediaType.APPLICATION_JSON).content(VALIDATE))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.valid").value(true))
        .andExpect(jsonPath("$.reason").value("OK"))
        .andExpect(jsonPath("$.discount").value(15));
  }

  @Test
  void validateReportsUsedAndExpiredCoupons() throws Exception {
    OrderCoupon used = new OrderCoupon("DONATE-ABC", "u1", 10, OffsetDateTime.now(), OffsetDateTime.now().plusDays(1));
    used.markUsed();
    when(repo.findByCodeAndUserId("DONATE-ABC", "u1")).thenReturn(Optional.of(used));
    mvc.perform(post("/coupon/validate").contentType(MediaType.APPLICATION_JSON).content(VALIDATE))
        .andExpect(jsonPath("$.valid").value(false))
        .andExpect(jsonPath("$.reason").value("USED"));

    when(repo.findByCodeAndUserId("DONATE-ABC", "u1"))
        .thenReturn(Optional.of(new OrderCoupon("DONATE-ABC", "u1", 10, OffsetDateTime.now().minusDays(40), OffsetDateTime.now().minusDays(10))));
    mvc.perform(post("/coupon/validate").contentType(MediaType.APPLICATION_JSON).content(VALIDATE))
        .andExpect(jsonPath("$.valid").value(false))
        .andExpect(jsonPath("$.reason").value("EXPIRED"));
  }

  @Test
  void validateUnknownCouponIsNotFound() throws Exception {
    when(repo.findByCodeAndUserId(any(), any())).thenReturn(Optional.empty());

    mvc.perform(post("/coupon/validate").contentType(MediaType.APPLICATION_JSON).content(VALIDATE))
        .andExpect(status().isNotFound());
  }
}
