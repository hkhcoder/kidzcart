FROM mcr.microsoft.com/dotnet/sdk:10.0 AS builder

WORKDIR /src

COPY AchievementsService/AchievementsService.csproj AchievementsService/
RUN dotnet restore AchievementsService/AchievementsService.csproj

COPY AchievementsService/ AchievementsService/
RUN dotnet publish AchievementsService/AchievementsService.csproj \
    -c Release \
    -o /app/publish \
    --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    fontconfig \
    libfreetype6 \
    libharfbuzz0b \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/publish .

# appsettings.json sets "Urls" to 127.0.0.1:5006 for the VM setup (behind
# Nginx). A plain URLS environment variable overrides it; ASPNETCORE_URLS
# would not, because appsettings.json takes precedence over it.
ENV URLS=http://+:4006

EXPOSE 4006

ENTRYPOINT ["dotnet", "AchievementsService.dll"]
