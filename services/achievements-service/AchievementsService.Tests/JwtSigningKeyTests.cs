using System.Text;
using AchievementsService.Infrastructure;

namespace AchievementsService.Tests;

public class JwtSigningKeyTests
{
    [Fact]
    public void ShortSecretIsStretchedToA64ByteSha512Key()
    {
        Assert.Equal(64, JwtSigningKey.GetBytes("short").Length);
    }

    [Fact]
    public void SecretOf32BytesOrMoreIsUsedAsIs()
    {
        const string secret = "unit-test-secret-that-is-at-least-32-bytes-long";
        Assert.Equal(Encoding.UTF8.GetBytes(secret), JwtSigningKey.GetBytes(secret));
    }
}
