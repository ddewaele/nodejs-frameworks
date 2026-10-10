import { domainOrganisations } from './domain-organisations.js';

describe('domainOrganisations', () => {
  it('should work', () => {
    expect(domainOrganisations()).toEqual('domain-organisations');
  });
});
