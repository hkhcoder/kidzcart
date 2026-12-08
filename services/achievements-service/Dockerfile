FROM mcr.microsoft.com/dotnet/sdk:8.0 AS builder

WORKDIR /src

COPY AchievementsService/AchievementsService.csproj AchievementsService/
RUN dotnet restore AchievementsService/AchievementsService.csproj

COPY AchievementsService/ AchievementsService/
RUN dotnet publish AchievementsService/AchievementsService.csproj \
    -c Release \
    -o /app/publish \
    --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    fontconfig \
    libfreetype6 \
    libharfbuzz0b \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/publish .

ENV ASPNETCORE_URLS=http://+:4006

EXPOSE 4006

ENTRYPOINT ["dotnet", "AchievementsService.dll"]
