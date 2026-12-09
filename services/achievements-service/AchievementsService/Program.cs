using AchievementsService.Infrastructure;
using AchievementsService.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using QuestPDF.Infrastructure;

QuestPDF.Settings.License = LicenseType.Community;
// Since QuestPDF 2026.9 a character missing from the fonts (e.g. a recipient name in
// a script the bundled Lato font lacks) fails the whole PDF. Render it as a blank
// instead, as before 2026.9, so certificates never 500 because of user input.
QuestPDF.Settings.ThrowOnMissingTextGlyphs = false;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var jwtSecret = builder.Configuration["JWT_SECRET"] ?? throw new InvalidOperationException("JWT_SECRET is required");
var jwtIssuer = builder.Configuration["JWT_ISSUER"] ?? "kids-marketplace";
var jwtAudience = builder.Configuration["JWT_AUDIENCE"] ?? "kids-marketplace";

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        o.MapInboundClaims = false;
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtIssuer,
            ValidAudience = jwtAudience,
            IssuerSigningKey = new SymmetricSecurityKey(JwtSigningKey.GetBytes(jwtSecret)),
            ClockSkew = TimeSpan.FromSeconds(15),
        };
    });

builder.Services.AddAuthorization();

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy
            .WithOrigins("http://localhost:4200", "http://127.0.0.1:4200")
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

builder.Services.AddHttpClient();
builder.Services.AddScoped<AchievementOrchestrator>();
builder.Services.AddSingleton<CertificatePdfRenderer>();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseDeveloperExceptionPage();
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseCors();
// HTTPS redirection is intentionally disabled — TLS is terminated at the
// reverse proxy / ingress level. The container only speaks plain HTTP internally.

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
