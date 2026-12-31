import React, { useEffect, useState } from "react";
import { MenuItem, Stack, TextField } from "@mui/material";
import Route from "../../routes/Route";

export function useReportScope() {
  const [mode, setMode] = useState("office");
  const [regionId, setRegionId] = useState("");
  return { mode, setMode, regionId, setRegionId, isRegional: mode === "region" };
}

export default function ReportScopePicker({ scope, token, disabled, onChange, children, horizontal = false }) {
  const [regions, setRegions] = useState([]);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!scope.isRegional) return;
    let active = true;
    const loadRegions = async () => {
      setLoadFailed(false);
      try {
        const response = await Route("GET", "/Common/getRegion", token, null, null);
        if (!active) return;
        if (response?.status === 200) setRegions(response.data || []);
        else setLoadFailed(true);
      } catch {
        if (active) setLoadFailed(true);
      }
    };
    loadRegions();
    return () => { active = false; };
  }, [scope.isRegional, token]);

  return (
    <Stack spacing={1} direction={horizontal ? { xs: "column", sm: "row" } : "column"} sx={horizontal ? { "& > *": { flex: 1, minWidth: 0 } } : undefined}>
      <TextField
        select
        label="Report scope"
        value={scope.mode}
        disabled={disabled}
        onChange={(event) => {
          scope.setMode(event.target.value);
          scope.setRegionId("");
          onChange();
        }}
      >
        <MenuItem value="office">Office</MenuItem>
        <MenuItem value="region">Region</MenuItem>
      </TextField>
      {scope.isRegional ? (
        <TextField
          select
          label="Region"
          value={scope.regionId}
          disabled={disabled}
          error={loadFailed}
          helperText={loadFailed ? "Could not load regions" : undefined}
          onChange={(event) => {
            scope.setRegionId(event.target.value);
            onChange();
          }}
        >
          <MenuItem value="ALL">ALL</MenuItem>
          {regions.map((region) => (
            <MenuItem key={region.region_id} value={region.region_id}>
              {region.region_name}
            </MenuItem>
          ))}
        </TextField>
      ) : children}
    </Stack>
  );
}
