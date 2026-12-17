
'use strict';

import DeskUI from "@loopar/document/chrome/desk-ui";
import { useDocument } from "@loopar/document";

import { fileIcons } from "@@file/defaults";

import fileManager from "@@file/file-manager";

import {useEffect, useState} from "react";
import {ImageIcon} from "@@tools/icons";
import LazyLoad from 'react-lazy-load';
import {cn} from "@cn/lib/utils";

export function FallbackFile({ src, ...props }: Record<string, any>) {
  const [loading, setLoading] = useState(true);
  const [isValidImage, setIsValidImage] = useState(false);
  const [imgRef, setImgRef] = useState(null);

  const handleLoad = (valid?) => {
    setIsValidImage(valid);
  }

  useEffect(() => {
    if(imgRef) setTimeout(() => setLoading(false), 100);
  }, [imgRef]);
  
  const Icon = props.icon || ImageIcon;
  const iconColor = props.iconColor || "text-slate-600/50";

  return (
    <LazyLoad offset={100} threshold={0.95}
      className="inset-0 w-full bg-gradient-to-b from-slate-900/20 to-slate-700/30 bg-no-repeat bg-center bg-cover p-0 m-0"
    >
      <>
        {(!isValidImage && !loading) &&
          <Icon
            className={cn(`w-full p-3 h-full object-containt transition-all ease-in duration-300 aspect-ratio-1/1`, iconColor)}
          />
        }
        <div className={`overflow-hidden w-full ${isValidImage ? "h-full" :''} p-0 m-0`}>
          <img
            alt={props.alt || "Image"}
            loading="lazy"
            decoding="async"
            data-nimg="1"
            className={`object-containt w-full h-full transition-all aspect-ratio-1/1`}
            // Use `src`, not `srcSet`: Cloudinary delivery URLs embed
            // transformation params separated by commas
            // (`c_fill,w_200,h_200,f_auto,q_auto/...`) which the
            // browser interprets as multiple sources when fed to
            // srcSet, producing broken URLs and a load failure.
            src={src}
            style={{color: "transparent", ...(!isValidImage ? {width: 0, height: 0} : {height: "100%"})}}
            onLoad={() => handleLoad(true)}
            onError={() => handleLoad(false)}
            ref={setImgRef}
          />
        </div>
      </>
    </LazyLoad>
  )
}

/** Custom body (no structure fields): the asset itself, full size. */
export default function FileManagerView() {
  const { ctrl, Document } = useDocument();
  const file = JSON.parse(Document.data.file_ref)[0];

  const type = fileManager.getFileType(file);
  const icon = fileIcons[type] || fileIcons["default"];
  const Icon = icon.icon;

  return (
    <DeskUI docRef={ctrl}>
      <div className='flex flex-1 flex-col items-center justify-between w-full h-full p-3'>
        <div className="container">
          <FallbackFile
            // Full-size first on the view page. The 200x200 preview
            // (`previewSrc`) is meant for thumbnails in lists/cards;
            // here the user is looking at the asset directly.
            src={file.src || file.previewSrc}
            icon={Icon}
            iconColor={file.color}
          />
        </div>
      </div>
    </DeskUI>
  );
}
