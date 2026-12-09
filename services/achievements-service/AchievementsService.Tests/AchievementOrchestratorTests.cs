using System.Net;
using System.Security.Claims;
using AchievementsService.Services;
using Microsoft.Extensions.Configuration;

namespace AchievementsService.Tests;

public class AchievementOrchestratorTests
{
    private readonly FakeDonationsApi _donations = new();

    private AchievementOrchestrator CreateOrchestrator() =>
        new(
            new FakeHttpClientFactory(_donations),
            new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?> { ["DONATIONS_SERVICE_URL"] = "http://product.test:4002/" })
                .Build());

    private static ClaimsPrincipal User(params (string Type, string Value)[] claims) =>
        new(new ClaimsIdentity(claims.Select(c => new Claim(c.Type, c.Value)), "test"));

    [Fact]
    public async Task UserWithoutAnIdIsUnauthorized()
    {
        var outcome = await CreateOrchestrator().LoadAsync(User(("name", "Ann")), CancellationToken.None);

        Assert.IsType<AchievementsUnauthorized>(outcome);
        Assert.Empty(_donations.Requests);
    }

    [Fact]
    public async Task CountsTheUsersDonationsAndBuildsTheCertificate()
    {
        _donations.Body = """[{"id":"d1"},{"id":"d2"}]""";

        var outcome = await CreateOrchestrator().LoadAsync(User(("userId", "u 1"), ("name", "Ann")), CancellationToken.None);

        var success = Assert.IsType<AchievementsLoadSuccess>(outcome);
        Assert.Equal(2, success.Certificate.DonationCount);
        Assert.Equal("Ann", success.Certificate.RecipientName);
        Assert.Contains("contributed 2 donation record(s)", success.Certificate.Body);
        Assert.Equal("http://product.test:4002/donations?userId=u%201", _donations.Requests.Single().AbsoluteUri);
    }

    [Fact]
    public async Task UserWithNoDonationsGetsAWelcomeCertificate()
    {
        var outcome = await CreateOrchestrator().LoadAsync(User(("userId", "u1"), ("name", "Ann")), CancellationToken.None);

        var success = Assert.IsType<AchievementsLoadSuccess>(outcome);
        Assert.Equal(0, success.Certificate.DonationCount);
        Assert.Contains("valued member", success.Certificate.Body);
    }

    [Fact]
    public async Task CertificateIdIsStablePerUserAndDiffersBetweenUsers()
    {
        var orchestrator = CreateOrchestrator();
        async Task<string> IdFor(string userId) =>
            ((AchievementsLoadSuccess)await orchestrator.LoadAsync(User(("userId", userId)), CancellationToken.None))
            .Certificate.CertificateId;

        var first = await IdFor("u1");

        Assert.Matches("^[0-9a-f]{16}$", first);
        Assert.Equal(first, await IdFor("u1"));
        Assert.NotEqual(first, await IdFor("u2"));
    }

    [Fact]
    public async Task RecipientFallsBackToEmailThenFriend()
    {
        var orchestrator = CreateOrchestrator();

        var withEmail = (AchievementsLoadSuccess)await orchestrator.LoadAsync(
            User(("sub", "u1"), ("email", "ann@example.com")), CancellationToken.None);
        var anonymous = (AchievementsLoadSuccess)await orchestrator.LoadAsync(User(("sub", "u1")), CancellationToken.None);

        Assert.Equal("ann@example.com", withEmail.Certificate.RecipientName);
        Assert.Equal("Friend", anonymous.Certificate.RecipientName);
    }

    [Fact]
    public async Task ProductServiceErrorIsReportedWithItsStatus()
    {
        _donations.Status = HttpStatusCode.ServiceUnavailable;
        _donations.Body = "mongo down";

        var outcome = await CreateOrchestrator().LoadAsync(User(("userId", "u1")), CancellationToken.None);

        var error = Assert.IsType<AchievementsUpstreamError>(outcome);
        Assert.Equal(503, error.StatusCode);
        Assert.Equal("mongo down", error.Detail);
    }
}
