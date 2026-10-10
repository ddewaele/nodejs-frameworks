import { domainIdentity } from './domain-identity.js';

describe('domainIdentity', () => {
  it('should work', () => {
    expect(domainIdentity()).toEqual('domain-identity');
  });
});
