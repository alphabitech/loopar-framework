import DefaultCheckbox from './base/default-checkbox.tsx';

export default function MetaCheckbox(props?) {
  return <DefaultCheckbox {...props} />
}

MetaCheckbox.metaFields = () => {
  return DefaultCheckbox.metaFields();
}