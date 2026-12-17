import { Droppable } from "@droppable";
import { createMemo } from "solid-js";
import { omit } from "solid-js";
import {ParticlesMaster} from "./particles/particles.tsx";
import { structure, singleStructure } from "./particles/particles-structure.ts";
import {utils} from "@global";

const getConfigAtPath = (structure?, path?) => {
  const keys = path.split(".");
  let current = structure;
  for (const key of keys) {
    if (current && key in current) {
      current = current[key];
    } else {
      return null;
    }
  }
  return current;
};

const updateNestedValuePlain = (obj?, path?, newValue?, configStructure?) => {
  const keys = path.split(".");
  const updated = Array.isArray(obj) ? [...obj] : { ...obj };
  let current = updated;

  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (!current[key] || typeof current[key] !== "object") {
      current[key] = {};
    } else {
      current[key] = Array.isArray(current[key]) ? [...current[key]] : { ...current[key] };
    }
    current = current[key];
  }
  
  const lastKey = keys[keys.length - 1];
  const configAtPath = getConfigAtPath(configStructure, path);
  
  if (configAtPath && Array.isArray(configAtPath.value)) {
    current[lastKey] = Array.isArray(newValue) ? [...newValue] : [0, newValue];
  }else {
    current[lastKey] = newValue;
  }
  
  return updated;
};

const applyDataToPlainStructure = (plainStructure?, data?, configStructure?) => {
  let updatedStructure = plainStructure;
  Object.keys(data).forEach((path) => {
    updatedStructure = updateNestedValuePlain(updatedStructure, path, data[path], configStructure);
  });
  return updatedStructure;
};

export default function MetaParticles(props: Record<string, any>) {
  const data = () => props.data || {};
  const options = createMemo(() => applyDataToPlainStructure(singleStructure, utils.JSONparse(data().particles_settings, {}), structure));

  return (
    <Droppable {...omit(props, "fullScreen", "children")}>
      <div class="absolute inset-0 z-0">
        <ParticlesMaster options={options()} id={data().key} fullScreen={props.fullScreen} />
        {props.children}
      </div>
    </Droppable>
  );
}

MetaParticles.metaFields =()=>{
  return [{
    group: "particles",
    elements: {
      particles_settings: {
        element: PARTICLES_SETTINGS,
      },
    }
  }]
}