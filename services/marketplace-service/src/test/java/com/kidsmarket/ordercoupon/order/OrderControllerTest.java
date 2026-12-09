package com.kidsmarket.ordercoupon.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kidsmarket.auth.web.RestExceptionHandler;
import com.kidsmarket.ordercoupon.coupon.OrderCoupon;
import com.kidsmarket.ordercoupon.coupon.OrderCouponRepository;
import java.time.OffsetDateTime;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.json.JsonMapper;

class OrderControllerTest {

  private final OrderRepository orders = mock(OrderRepository.class);
  private final OrderCouponRepository coupons = mock(OrderCouponRepository.class);
  private MockMvc mvc;

  @BeforeEach
  void setUp() {
    when(orders.save(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
    mvc =
        MockMvcBuilders.standaloneSetup(new OrderController(orders, coupons, JsonMapper.builder().build()))
            .setControllerAdvice(new RestExceptionHandler())
            .build();
  }

  private static String body(String couponCode) {
    String coupon = couponCode == null ? "" : ",\"couponCode\":\"" + couponCode + "\"";
    return "{\"userId\":\"u1\",\"items\":["
        + "{\"productId\":\"p1\",\"name\":\"Book\",\"price\":333,\"qty\":2},"
        + "{\"productId\":\"p2\",\"name\":\"Toy\",\"price\":100,\"qty\":1}]"
        + coupon
        + "}";
  }

  private static OrderCoupon coupon(int discount, OffsetDateTime expiresAt) {
    return new OrderCoupon("DONATE-ABC", "u1", discount, OffsetDateTime.now().minusDays(1), expiresAt);
  }

  @Test
  void checkoutWithoutCouponChargesTheSubtotal() throws Exception {
    mvc.perform(post("/orders/checkout").contentType(MediaType.APPLICATION_JSON).content(body(null)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.subtotal").value(766))
        .andExpect(jsonPath("$.discountApplied").value(0))
        .andExpect(jsonPath("$.total").value(766))
        .andExpect(jsonPath("$.paymentStatus").value("PAID_MOCK"));
    verify(coupons, never()).findByCodeAndUserId(any(), any());
  }

  @Test
  void validCouponIsAppliedRoundedDownAndMarkedUsed() throws Exception {
    OrderCoupon c = coupon(10, OffsetDateTime.now().plusDays(5));
    when(coupons.findByCodeAndUserId("DONATE-ABC", "u1")).thenReturn(Optional.of(c));

    mvc.perform(post("/orders/checkout").contentType(MediaType.APPLICATION_JSON).content(body(" DONATE-ABC ")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.subtotal").value(766))
        .andExpect(jsonPath("$.discountApplied").value(76))
        .andExpect(jsonPath("$.total").value(690))
        .andExpect(jsonPath("$.couponCode").value("DONATE-ABC"));

    assertThat(c.isUsed()).isTrue();
    verify(coupons).save(c);
  }

  @Test
  void alreadyUsedCouponIsRejected() throws Exception {
    OrderCoupon c = coupon(10, OffsetDateTime.now().plusDays(5));
    c.markUsed();
    when(coupons.findByCodeAndUserId("DONATE-ABC", "u1")).thenReturn(Optional.of(c));

    mvc.perform(post("/orders/checkout").contentType(MediaType.APPLICATION_JSON).content(body("DONATE-ABC")))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("Coupon already used"));
    verify(orders, never()).save(any());
  }

  @Test
  void expiredCouponIsRejected() throws Exception {
    when(coupons.findByCodeAndUserId("DONATE-ABC", "u1"))
        .thenReturn(Optional.of(coupon(10, OffsetDateTime.now().minusMinutes(1))));

    mvc.perform(post("/orders/checkout").contentType(MediaType.APPLICATION_JSON).content(body("DONATE-ABC")))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("Coupon expired"));
  }

  @Test
  void unknownCouponIsNotFound() throws Exception {
    when(coupons.findByCodeAndUserId(any(), any())).thenReturn(Optional.empty());

    mvc.perform(post("/orders/checkout").contentType(MediaType.APPLICATION_JSON).content(body("NOPE")))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.message").value("Coupon not found"));
  }

  @Test
  void checkoutWithNoItemsFailsValidation() throws Exception {
    mvc.perform(
            post("/orders/checkout")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"userId\":\"u1\",\"items\":[]}"))
        .andExpect(status().isBadRequest());
    verify(orders, never()).save(any());
  }
}
