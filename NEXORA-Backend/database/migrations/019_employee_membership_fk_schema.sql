DO $$
DECLARE
  memberships_table OID := 'public.company_memberships'::regclass;
  parties_table OID := 'public.erp_parties'::regclass;
  expected_membership_columns SMALLINT[];
  expected_party_columns SMALLINT[];
  current_constraint RECORD;
  constraint_exists BOOLEAN := FALSE;
  employee_reference_nullable BOOLEAN;
BEGIN
  SELECT ARRAY[
    (SELECT attnum FROM pg_attribute
     WHERE attrelid = memberships_table AND attname = 'company_id' AND NOT attisdropped),
    (SELECT attnum FROM pg_attribute
     WHERE attrelid = memberships_table AND attname = 'employee_id' AND NOT attisdropped)
  ] INTO expected_membership_columns;

  SELECT ARRAY[
    (SELECT attnum FROM pg_attribute
     WHERE attrelid = parties_table AND attname = 'company_id' AND NOT attisdropped),
    (SELECT attnum FROM pg_attribute
     WHERE attrelid = parties_table AND attname = 'id' AND NOT attisdropped)
  ] INTO expected_party_columns;

  IF array_position(expected_membership_columns, NULL::SMALLINT) IS NOT NULL
     OR array_position(expected_party_columns, NULL::SMALLINT) IS NOT NULL THEN
    RAISE EXCEPTION
      'Cannot repair memberships_employee_company_fk: required company or employee columns are missing.';
  END IF;

  SELECT NOT attnotnull
  INTO employee_reference_nullable
  FROM pg_attribute
  WHERE attrelid = memberships_table
    AND attname = 'employee_id'
    AND NOT attisdropped;
  IF employee_reference_nullable IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION
      'Cannot repair memberships_employee_company_fk: employee_id must be nullable for employee deletion.';
  END IF;

  SELECT contype, confrelid, conkey, confkey, confdeltype, convalidated
  INTO current_constraint
  FROM pg_constraint
  WHERE conrelid = memberships_table
    AND conname = 'memberships_employee_company_fk';
  constraint_exists := FOUND;

  IF constraint_exists THEN
    IF current_constraint.contype = 'f'
       AND current_constraint.confrelid = parties_table
       AND current_constraint.conkey = expected_membership_columns
       AND current_constraint.confkey = expected_party_columns
       AND current_constraint.confdeltype = 'n'
       AND current_constraint.convalidated THEN
      RETURN;
    END IF;

    IF current_constraint.contype <> 'f' THEN
      RAISE EXCEPTION
        'Cannot repair memberships_employee_company_fk: the constraint name is already used by a non-foreign-key constraint.';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.company_memberships membership
    WHERE membership.employee_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.erp_parties employee
        WHERE employee.id = membership.employee_id
          AND employee.company_id = membership.company_id
          AND employee.party_type = 'EMPLOYEE'
      )
  ) THEN
    RAISE EXCEPTION
      'Cannot repair memberships_employee_company_fk: existing employee links do not match public.erp_parties.';
  END IF;

  IF constraint_exists THEN
    ALTER TABLE public.company_memberships
      DROP CONSTRAINT memberships_employee_company_fk;
  END IF;

  ALTER TABLE public.company_memberships
    ADD CONSTRAINT memberships_employee_company_fk
    FOREIGN KEY (company_id, employee_id)
    REFERENCES public.erp_parties(company_id, id)
    ON DELETE SET NULL (employee_id);
END $$;
