# syntax=docker/dockerfile:1
# Multi-platform: docker buildx build --platform linux/amd64,linux/arm64 ...
# The WAR is plain Java bytecode, so Maven runs on the build machine's own
# platform ($BUILDPLATFORM) and only the small runtime stage is per-platform.
FROM --platform=$BUILDPLATFORM maven:3.9-eclipse-temurin-21-alpine AS builder

WORKDIR /app

COPY pom.xml .
RUN mvn dependency:go-offline -q

COPY src ./src
RUN mvn package -DskipTests -q

FROM eclipse-temurin:21-jre-alpine AS runtime

WORKDIR /app

RUN apk add --no-cache curl \
    && addgroup -S app && adduser -S -G app app

# The project builds a WAR (so it can also be deployed to an external Tomcat,
# as on the Vagrant VMs). Spring Boot makes that WAR executable with its own
# embedded Tomcat 11, so java -jar works here.
COPY --from=builder /app/target/marketplace-service-*.war app.war

USER app

EXPOSE 4001

ENTRYPOINT ["java", "-jar", "app.war"]
