import Cookies from 'js-cookie';

export const set = (name, value, options: Record<string, any> = {}) => {
  Cookies.set(name, value, options);
};

export const get = (name, ootions: Record<string, any> = {}) => { 
  
  const value = Cookies.get(name, ootions);

  if(value === 'undefined') {
    return undefined;
  }

  if(value === 'true') {
    return true;
  }

  if(value === 'false') {
    return false;
  }

  return value;
};

export const remove = (name, options: Record<string, any> = {}) => {
  Cookies.remove(name, options);
};

const CookieManager = {
  set,
  get,
  remove
};

export default CookieManager;