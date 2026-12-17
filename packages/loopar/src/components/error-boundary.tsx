import { Errored } from "solid-js";
import type { JSX } from "@solidjs/web";
import { __ } from "@global/i18n";

const formatComponentStack = (componentStack?) => {
  const stackLines = componentStack.split("\n");
  const formattedStackLines = stackLines.map((line) => {
    const filePathIndex = line.indexOf(" (");
    if (filePathIndex > -1) {
      const cleanLine = line.substring(0, filePathIndex);
      return cleanLine.trim();
    }
    return line;
  });
  return formattedStackLines.join("\n");
}

function fallbackRender(error: any) {
  console.error(error);
  if(process.env.NODE_ENV === 'production') {
    return (
      <div
        class='flex justify-center items-center flex-col min-h-screen bg-background'
      >
        <h1 class='text-[20vw] m-0 text-red-500'>{__("Error")}</h1>
        <span class='text-2xl m-0'>{__("Something went wrong! Please try again later")}</span>
        <hr class='w-[50%] mt-10'/>
        <span class='text-4xl mt-4'>{__("Loopar")}</span>
      </div>
    );
  }
  return (
    <div class='bg-background p-4 rounded-md monospace pre-wrap'>
      <h4>{__("Browser error detected:")}</h4>
      <details style={{ "white-space": 'pre-wrap' }}>
        <p class='text-red-700'>{__("Error")}</p>
        <p class='text-red-500'>
        {error.message}
        </p>
        <br />
        <p class='text-red-400'>
        {formatComponentStack(error.stack)}
        </p>
      </details>
    </div>
  );
}

/** Last-resort boundary of the app: what failed, instead of a blank page. */
export function ErrorBoundary(props: { children?: JSX.Element }) {
  return (
    <Errored fallback={(err) => fallbackRender(err())}>
      {props.children}
    </Errored>
  );
}
