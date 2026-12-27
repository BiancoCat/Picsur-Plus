import { Component } from '@angular/core';
@Component({
  template: `<main class="ui-home">
    <div class="auth-box">
      <h1>没有访问权限</h1>
      <p>请登录有此权限的账户。</p>
      <a class="ui-text-link" href="/user/login">前往登录</a>
    </div>
  </main>`,
})
export class E401Component {}
