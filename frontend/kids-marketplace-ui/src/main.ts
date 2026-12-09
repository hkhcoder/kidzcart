import { provideZoneChangeDetection } from '@angular/core';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import { AppModule } from './app/app.module';

// Angular 21+ bootstraps zoneless by default. For NgModule apps, zone-based change
// detection must be passed here as applicationProviders; adding it to AppModule
// providers has no effect.
platformBrowserDynamic()
  .bootstrapModule(AppModule, {
    applicationProviders: [provideZoneChangeDetection({ eventCoalescing: true })],
  })
  .catch(err => console.error(err));
