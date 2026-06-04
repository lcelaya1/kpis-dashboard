-- Seed 12 LEINN Team Companies
-- Run AFTER schema.sql

insert into companies (name, lab, color, data_mode, spreadsheet_id, sheet_config, active) values
  -- Barcelona (4)
  ('BCN Company 1', 'Barcelona', '#3b82f6', 'auto', '1-QQYCYt0JWrzAEHPXCQGdSfB-Sixd9wD0kz3J7sOv4o', null, true),
  ('BCN Company 2', 'Barcelona', '#3b82f6', 'manual', null, null, true),
  ('BCN Company 3', 'Barcelona', '#3b82f6', 'manual', null, null, true),
  ('BCN Company 4', 'Barcelona', '#3b82f6', 'manual', null, null, true),
  -- Madrid (6)
  ('OWNIT', 'Madrid', '#f97316', 'mapping', '1zgTP_cjx6mDP7Ihwh3OibD3i2NcFCYvOIZXhf54D3rc', '{
    "mode": "mapping",
    "summary_sheet": "Tracker Ownit",
    "company_row": "last",
    "laner_name_col": "B",
    "kpi_columns": {
      "obvs_value": "C",
      "lps_value": "E",
      "bps_value": "G",
      "cp_value": "I",
      "beneficio_value": "K",
      "facturacion_value": "M"
    },
    "targets": {
      "obvs": 150,
      "lps": 18,
      "bps": 66,
      "beneficio": 7000,
      "facturacion": 15000
    }
  }', true),
  ('MAD Company 2', 'Madrid', '#f97316', 'manual', null, null, true),
  ('MAD Company 3', 'Madrid', '#f97316', 'manual', null, null, true),
  ('MAD Company 4', 'Madrid', '#f97316', 'manual', null, null, true),
  ('MAD Company 5', 'Madrid', '#f97316', 'manual', null, null, true),
  ('MAD Company 6', 'Madrid', '#f97316', 'manual', null, null, true),
  -- Málaga (2)
  ('MLG Company 1', 'Málaga', '#10b981', 'manual', null, null, true),
  ('MLG Company 2', 'Málaga', '#10b981', 'manual', null, null, true);

-- Seed pending audits for all companies
insert into audits (company_id, audit_type, result)
select id, unnest(array['financiera', 'legal', 'tecnologica']), 'pendiente'
from companies;
