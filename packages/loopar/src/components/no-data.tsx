import { __ } from "@global/i18n";

export default function NoData() {
  return (
    <div class="empty-state">
      <div class="empty-state-container">
        <div class="state-figure">
          <img class="img-fluid" src="/assets/images/illustration/img_nodatafound.svg" alt="" />
        </div>
        <h3 class="state-header">{__("No Content, Yet.")}</h3>
        <p class="state-description lead text-muted">{__("Use the button below to add content.")}</p>
        <div class="state-action">
          <a class="btn btn-primary btn-lg" href="">{__("Add Content")}</a>
        </div>
      </div>
    </div>
  );
}
