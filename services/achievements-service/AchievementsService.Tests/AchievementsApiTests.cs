using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace AchievementsService.Tests;

/// <summary>
/// Runs the real ASP.NET Core pipeline (routing, JWT authentication, controllers,
/// PDF rendering) in memory. Only the product service is faked.
/// </summary>
public class AchievementsApiTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly FakeDonationsApi _donations = new();
    private readonly WebApplicationFactory<Program> _factory;

    public AchievementsApiTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory.WithWebHostBuilder(b =>
        {
            b.UseSetting("DONATIONS_SERVICE_URL", "http://product.test:4002");
            b.ConfigureTestServices(services =>
                services.AddHttpClient(Options.DefaultName).ConfigurePrimaryHttpMessageHandler(() => _donations));
        });
    }

    /// <summary>Signs a token with the same key, issuer and audience the app validates against.</summary>
    private string Token(string userId, string name, DateTime? expires = null, SecurityKey? key = null)
    {
        var validation = _factory.Services
            .GetRequiredService<IOptionsMonitor<JwtBearerOptions>>()
            .Get(JwtBearerDefaults.AuthenticationScheme)
            .TokenValidationParameters;
        var now = DateTime.UtcNow;
        var token = new JwtSecurityToken(
            issuer: validation.ValidIssuer,
            audience: validation.ValidAudience,
            claims: new[] { new Claim("userId", userId), new Claim("name", name) },
            notBefore: now.AddMinutes(-10),
            expires: expires ?? now.AddHours(1),
            signingCredentials: new SigningCredentials(key ?? validation.IssuerSigningKey, SecurityAlgorithms.HmacSha256));
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private HttpClient Client(string? token = null)
    {
        var client = _factory.CreateClient();
        if (token != null)
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    [Fact]
    public async Task HealthIsPublic()
    {
        var res = await Client().GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task AchievementsRequireAToken()
    {
        var res = await Client().GetAsync("/achievements/me");

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        Assert.Empty(_donations.Requests);
    }

    [Fact]
    public async Task TokenSignedWithAnotherKeyIsRejected()
    {
        var otherKey = new SymmetricSecurityKey(new byte[64]);

        var res = await Client(Token("u1", "Ann", key: otherKey)).GetAsync("/achievements/me");

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task ExpiredTokenIsRejected()
    {
        var res = await Client(Token("u1", "Ann", expires: DateTime.UtcNow.AddMinutes(-5))).GetAsync("/achievements/me");

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task ValidTokenReturnsDonationsAndCertificate()
    {
        _donations.Body = """[{"id":"d1"}]""";

        var res = await Client(Token("u1", "Ann")).GetAsync("/achievements/me");

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var json = await res.Content.ReadAsStringAsync();
        Assert.Contains("\"donationCount\":1", json);
        Assert.Contains("\"recipientName\":\"Ann\"", json);
        Assert.Equal("http://product.test:4002/donations?userId=u1", _donations.Requests.Single().AbsoluteUri);
    }

    [Fact]
    public async Task CertificateIsAPdfEvenForNamesOutsideTheBundledFont()
    {
        // Lato has no CJK or emoji glyphs; since QuestPDF 2026.9 that throws unless
        // Program.cs disables ThrowOnMissingTextGlyphs.
        var res = await Client(Token("u1", "李雷 🌟")).GetAsync("/achievements/me/certificate");

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("application/pdf", res.Content.Headers.ContentType?.MediaType);
        var bytes = await res.Content.ReadAsByteArrayAsync();
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(bytes, 0, 4));
    }

    [Fact]
    public async Task ProductServiceFailureIsPassedThrough()
    {
        _donations.Status = HttpStatusCode.ServiceUnavailable;

        var res = await Client(Token("u1", "Ann")).GetAsync("/achievements/me");

        Assert.Equal(HttpStatusCode.ServiceUnavailable, res.StatusCode);
    }
}
