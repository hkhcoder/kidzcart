import { NgModule } from '@angular/core';

import { SharedModule } from '../../shared/shared.module';
import { GiftHelperComponent } from '../../pages/gift-helper/gift-helper.component';
import { GiftHelperRoutingModule } from './gift-helper-routing.module';

@NgModule({
  declarations: [GiftHelperComponent],
  imports: [SharedModule, GiftHelperRoutingModule],
})
export class GiftHelperModule {}
