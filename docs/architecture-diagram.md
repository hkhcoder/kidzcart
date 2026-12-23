# KidzCart architecture (Vagrant VMs)

Architecture of the Vagrant setup (vagrant-ai branch): six VMs on the 192.168.56.x network.
Preview: VS Code Markdown preview with Mermaid support, or paste the code block into https://mermaid.live

```mermaid
flowchart LR
  U(["Student's browser<br/>http://frontend:4000"])

  subgraph FE["frontend VM · 192.168.56.10"]
    NG["<b>Nginx :4000</b><br/>Angular app (HTML, CSS, JS)<br/>+ /api reverse proxy"]
  end

  subgraph MK["marketplace VM · 192.168.56.11"]
    TC["<b>Tomcat :4001</b><br/>Spring Boot · Java 21<br/>auth · orders · coupons"]
  end

  subgraph PR["product VM · 192.168.56.12"]
    EX["<b>Express API :4002</b><br/>Node.js 24 · PM2<br/>products · donations"]
    CW["coupon-worker"]
    NW["notification-worker"]
  end

  subgraph AC["achievement VM · 192.168.56.13"]
    AN["<b>Nginx :4006 → Kestrel :5006</b><br/>.NET 10<br/>achievements · PDF certificates"]
  end

  subgraph AS["assistant VM · 192.168.56.15"]
    FA["<b>FastAPI :4008</b><br/>AI Gift Helper<br/>Ollama :11434 · qwen2.5:1.5b"]
  end

  subgraph IN["infra VM · 192.168.56.14"]
    MY[("<b>MySQL</b><br/>:3306")]
    MO[("<b>MongoDB</b><br/>:27017")]
    RD[("<b>Redis</b><br/>:6379")]
    RQ[["<b>RabbitMQ</b><br/>:5672"]]
  end

  U ==> |"HTTP :4000"| NG
  NG ==> |"/api/auth · users<br/>orders · coupon"| TC
  NG ==> |"/api/products<br/>donations"| EX
  NG ==> |"/api/achievements"| AN
  NG ==> |"/api/assistant"| FA

  TC --> |"users · orders"| MY
  EX --> |"documents"| MO
  EX --> |"cache 300 s"| RD
  EX -.-> |"publish"| RQ
  CW -.-> |"consume<br/>km.donation.coupon"| RQ
  NW -.-> |"consume<br/>km.notifications"| RQ
  NW --> |"save"| MO

  CW --> |"/coupon/generate"| TC
  EX --> |"/coupon/generate"| TC
  AN --> |"/donations?userId="| EX
  FA --> |"matching products"| EX
  FA --> |"answer cache 1 h"| RD

  classDef user fill:#ffd84a,stroke:#b38f00,stroke-width:2px,color:#1a1400,font-size:20px
  classDef entry fill:#00a862,stroke:#00663b,stroke-width:3px,color:#ffffff,font-size:20px
  classDef java fill:#fff1e0,stroke:#f08c00,stroke-width:2px,color:#3d2400,font-size:20px
  classDef nodejs fill:#e6f9ef,stroke:#00a862,stroke-width:2px,color:#06301c,font-size:20px
  classDef dotnet fill:#f1e8ff,stroke:#7c3aed,stroke-width:2px,color:#24104d,font-size:20px
  classDef ai fill:#ffe8f0,stroke:#d6336c,stroke-width:2px,color:#4a0f24,font-size:20px
  classDef data fill:#0b0b10,stroke:#22d48a,stroke-width:2px,color:#e6f4ec,font-size:20px

  class U user
  class NG entry
  class TC java
  class EX,CW,NW nodejs
  class AN dotnet
  class FA ai
  class MY,MO,RD,RQ data

  style FE fill:#f2fff8,stroke:#00a862,stroke-width:2px,color:#00663b,font-size:20px
  style MK fill:#fffaf2,stroke:#f08c00,stroke-width:2px,color:#8a5000,font-size:20px
  style PR fill:#f2fff8,stroke:#00a862,stroke-width:2px,color:#00663b,font-size:20px
  style AC fill:#faf6ff,stroke:#7c3aed,stroke-width:2px,color:#4c1d95,font-size:20px
  style AS fill:#fff6f9,stroke:#d6336c,stroke-width:2px,color:#8f1d44,font-size:20px
  style IN fill:#eef1f5,stroke:#0b0b10,stroke-width:2px,color:#0b0b10,font-size:20px

  linkStyle 0,1,2,3,4 stroke:#00a862,stroke-width:3px
  linkStyle 5,6,7,11,16 stroke:#0a5cff,stroke-width:2px
  linkStyle 8,9,10 stroke:#d6336c,stroke-width:2px
  linkStyle 12,13,14,15 stroke:#f08c00,stroke-width:2px
```
