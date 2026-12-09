import React from 'react';
import CookiesContext from './context';
import ClientManager from './client-manager';

export default function CookiesProvider(props?) {
  const { manager = new ClientManager({ updater: props.updater }), children } = props;

  return (
    <CookiesContext.Provider value={manager}>
      {children}
    </CookiesContext.Provider>
  );
}