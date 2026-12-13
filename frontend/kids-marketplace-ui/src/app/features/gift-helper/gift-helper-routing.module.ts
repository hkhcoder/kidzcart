import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

import { GiftHelperComponent } from '../../pages/gift-helper/gift-helper.component';

// Public page: parents can ask for gift ideas without logging in.
const routes: Routes = [{ path: '', component: GiftHelperComponent }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class GiftHelperRoutingModule {}
