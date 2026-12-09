package com.kidsmarket;

import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.servlet.support.SpringBootServletInitializer;

/**
 * Required when the app is deployed as a WAR into a standalone Tomcat.
 * Tomcat discovers this class and uses it to boot the Spring context.
 * (The WAR is also executable via `java -jar` for container deployments.)
 */
public class ServletInitializer extends SpringBootServletInitializer {

  @Override
  protected SpringApplicationBuilder configure(SpringApplicationBuilder application) {
    return application.sources(MarketplaceApplication.class);
  }
}
