import { Policy, policy } from 'picsur-shared/dist/dto/api/gallery.dto';
export class PolicyForm {
  formatLabels = {
    native: '原生模式',
    smart: '智能模式',
    original: '原始格式',
    webp: 'WebP',
  };
  policyLabels = {
    public: '公开访问',
    private: '仅自己',
    allow: '域名白名单',
    deny: '来源黑名单',
  };
  mode: Policy['mode'] | 'inherit' = 'inherit';
  domains = '';
  allowEmpty = false;
  setPolicy(rule: Policy | null) {
    this.mode = rule?.mode ?? 'inherit';
    this.domains = rule?.domains.join(', ') ?? '';
    this.allowEmpty = rule?.empty ?? false;
  }
  rule(): Policy | null {
    if (this.mode === 'inherit') return null;
    const domains =
      this.mode === 'allow' || this.mode === 'deny'
        ? this.domains
            .toLowerCase()
            .split(/[,，\s]+/)
            .filter(Boolean)
        : [];
    const r = policy.safeParse({
      mode: this.mode,
      domains,
      empty: this.allowEmpty,
    });
    if (!r.success || (this.mode === 'allow' && !domains.length))
      throw Error('请填写有效域名，如 blog.example.com');
    return r.data;
  }
}
