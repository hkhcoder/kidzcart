FROM maven:3.9-eclipse-temurin-21-alpine AS builder

WORKDIR /app

COPY pom.xml .
RUN mvn dependency:go-offline -q

COPY src ./src
RUN mvn package -DskipTests -q

FROM eclipse-temurin:21-jre-alpine AS runtime

WORKDIR /app

RUN apk add --no-cache curl

# The project builds a WAR (so it can also be deployed to an external Tomcat,
# as on the Vagrant VMs). Spring Boot makes that WAR executable with its own
# embedded Tomcat 11, so java -jar works here.
COPY --from=builder /app/target/marketplace-service-*.war app.war

EXPOSE 4001

ENTRYPOINT ["java", "-jar", "app.war"]
