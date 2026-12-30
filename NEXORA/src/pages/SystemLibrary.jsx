import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BadgeCheck, Calculator, Handshake, Info, Package, Save, ScanBarcode, Scale, UserRound, Users } from 'lucide-react';
import { getActiveDepartments, getData, getSession, generateBusinessId, generateReferenceNumber, hasPermission, logActivity, saveData, updateData } from '../services/storage';
import {
  createCompanyErpMaster, createCompanyParty, getAllCompanyErpMasters, getAllCompanyParties,
  getCompanyErpMasters, getCompanyParties, setCompanyErpMasterStatus, setCompanyPartyStatus,
  updateCompanyErpMaster, updateCompanyParty, getManagedUserOptions, createCompanyEmployee,
  createEmployeeLoginAccount,
  getCompanyModuleSettings, updateCompanyModuleSetting
} from '../services/authApi';

const libraryKeys = ['item', 'product', 'service', 'employee', 'customer', 'supplier'];

const moduleDefinitions = {
  item: { title: 'Item', section: 'items', party: false, prefix: 'ITEM', defaults: { code: '', barcode: '', name: '', uom: 'Piece', category: 'General', tax: 'VAT 15%', cost: '', sellingPrice: '', priceType: 'After VAT', state: 'Active', description: '' } },
  product: { title: 'Product', section: 'products', party: false, prefix: 'PROD', defaults: { code: '', barcode: '', name: '', uom: 'Piece', category: 'General', tax: 'VAT 15%', cost: '', sellingPrice: '', priceType: 'After VAT', state: 'Active', description: '' } },
  service: { title: 'Service', section: 'services', party: false, prefix: 'SERV', defaults: { code: '', localCode: '', internationalCode: '', name: '', uom: 'Service', category: 'General', tax: 'VAT 15%', cost: '', sellingPrice: '', priceType: 'After VAT', state: 'Active', description: '' } },
  employee: { title: 'Employee', section: 'employees', party: true, prefix: 'EMP', defaults: { code: '', fullName: '', dateOfBirth: '', nationality: 'Ethiopian', maritalStatus: 'Single', identificationType: 'Ethiopian National ID (Fayda)', identificationNumber: '', state: 'Active', email: '', mobilePhone: '', department: '', position: '' } },
  customer: { title: 'Customer', section: 'customers', party: true, prefix: 'CUS', defaults: { code: '', partyType: 'Personal', title: 'Mr.', firstName: '', middleName: '', lastName: '', organizationName: '', tradeName: '', organizationType: 'Private Limited Company (PLC)', category: 'Regular Customer', name: '', mobilePhone: '', email: '', country: 'Ethiopia', city: '', tinNumber: '', state: 'Active' } },
  supplier: { title: 'Supplier', section: 'suppliers', party: true, prefix: 'SUP', defaults: { code: '', partyType: 'Personal', title: 'Mr.', firstName: '', middleName: '', lastName: '', organizationName: '', tradeName: '', organizationType: 'Private Limited Company (PLC)', category: 'Local Supplier', name: '', mobilePhone: '', email: '', country: 'Ethiopia', city: '', tinNumber: '', state: 'Active' } }
};

const documentColumns = {
  item: [
    { key: 'code', label: 'Item Code' }, { key: 'name', label: 'Item Name' },
    { key: 'category', label: 'Category' }, { key: 'uom', label: 'Unit' },
    { key: 'sellingPrice', label: 'Selling Price' }, { key: 'state', label: 'State' }
  ],
  product: [
    { key: 'code', label: 'Product Code' }, { key: 'name', label: 'Product Name' },
    { key: 'category', label: 'Category' }, { key: 'uom', label: 'Unit' },
    { key: 'sellingPrice', label: 'Selling Price' }, { key: 'state', label: 'State' }
  ],
  service: [
    { key: 'code', label: 'Service Code' }, { key: 'name', label: 'Service Name' },
    { key: 'category', label: 'Category' }, { key: 'sellingPrice', label: 'Price' },
    { key: 'state', label: 'State' }
  ],
  employee: [
    { key: 'code', label: 'Employee Code' }, { key: 'name', label: 'Employee Name' },
    { key: 'department', label: 'Department' }, { key: 'position', label: 'Position' },
    { key: 'mobilePhone', label: 'Phone' }, { key: 'state', label: 'State' }
  ],
  customer: [
    { key: 'code', label: 'Customer Code' }, { key: 'name', label: 'Customer Name' },
    { key: 'partyType', label: 'Type' }, { key: 'mobilePhone', label: 'Phone' },
    { key: 'email', label: 'Email' }, { key: 'state', label: 'State' }
  ],
  supplier: [
    { key: 'code', label: 'Supplier Code' }, { key: 'name', label: 'Supplier Name' },
    { key: 'partyType', label: 'Type' }, { key: 'mobilePhone', label: 'Phone' },
    { key: 'email', label: 'Email' }, { key: 'state', label: 'State' }
  ]
};

const defaultCategories = {
  item: ['General', 'Raw Material', 'Finished Goods', 'Consumables'],
  product: ['General', 'Manufactured', 'Resale', 'Packaged'],
  service: ['General', 'Professional', 'Maintenance', 'Subscription'],
  employee: ['Full-Time Employee', 'Part-Time Employee', 'Contract', 'Temporary', 'Permanent'],
  customer: ['Individual Customer', 'Corporate Customer', 'Wholesale Customer', 'Retail Customer', 'VIP Customer', 'Regular Customer'],
  supplier: ['Local Supplier', 'International Supplier', 'Manufacturer', 'Distributor', 'Wholesaler', 'Service Supplier']
};

const tabs = ['Property', 'Category'];

function makeId(prefix, setting, section) {
  if (section) return generateBusinessId(prefix, section);
  const start = Number(setting?.startingNumber || 1);
  const digits = Number(setting?.digits || 5);
  const separator = setting?.separator ?? '-';
  return `${prefix}${separator}${String(start).padStart(digits, '0')}`;
}

function findStoreByIdentity(stores, identity) {
  if (!identity) return null;
  const normalizedIdentity = String(identity).trim().toLowerCase();
  return (stores || []).find(store =>
    [store.id, store.code, store.name].some(value =>
      value != null && String(value).trim().toLowerCase() === normalizedIdentity
    )
  ) || null;
}

function storeMatches(balanceStore, store) {
  if (!store) return false;
  const values = [store.id, store.code, store.name]
    .filter(value => value != null)
    .map(value => String(value).trim().toLowerCase());
  return values.includes(String(balanceStore || '').trim().toLowerCase());
}

function findRecordByIdentity(records, identity) {
  if (!identity) return null;
  const normalizedIdentity = String(identity).trim().toLowerCase();
  return (records || []).find(record =>
    [record.id, record.code, record.name].some(value =>
      value != null && String(value).trim().toLowerCase() === normalizedIdentity
    )
  ) || null;
}

export default function SystemLibrary({ moduleKey }) {
  if (!libraryKeys.includes(moduleKey)) return null;
  const definition = moduleDefinitions[moduleKey];
  const isMasterModule = ['item', 'product', 'service'].includes(moduleKey);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const data = useMemo(() => getData(), [refreshVersion]);
  const [remoteModuleSetting, setRemoteModuleSetting] = useState(null);
  const [moduleSettingsLoading, setModuleSettingsLoading] = useState(true);
  const [moduleSettingsError, setModuleSettingsError] = useState('');
  const [moduleSettingsSaving, setModuleSettingsSaving] = useState(false);
  const [moduleSettingsRequest, setModuleSettingsRequest] = useState(0);
  const library = data.systemLibrary || {};
  const moduleData = { ...(library[moduleKey] || {}), ...(remoteModuleSetting?.configuration || {}) };
  const uomRecords = data.miscLibraries?.unitsOfMeasurement || [];
  const activeUomRecords = uomRecords.filter(unit => String(unit.status || 'Active').toLowerCase() !== 'inactive' && unit.name);
  const activeUomNames = activeUomRecords.map(unit => unit.name);
  const [mainTab, setMainTab] = useState('Window');
  const [subTab, setSubTab] = useState('General');
  const [partyType, setPartyType] = useState('Personal');
  const [editing, setEditing] = useState(null);
  const [beginningBalance, setBeginningBalance] = useState({ quantity: '', unitCost: '' });
  const [viewingRecord, setViewingRecord] = useState(null);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [showGrid, setShowGrid] = useState(true);
  const [search, setSearch] = useState('');
  const [searchField, setSearchField] = useState('name');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortKey, setSortKey] = useState('code');
  const [sortDir, setSortDir] = useState('asc');
  const [page, setPage] = useState(1);
  const [masterRecords, setMasterRecords] = useState([]);
  const [masterTotal, setMasterTotal] = useState(0);
  const [masterLoading, setMasterLoading] = useState(false);
  const [masterSaving, setMasterSaving] = useState(false);
  const [masterError, setMasterError] = useState('');
  const [employeeRecords, setEmployeeRecords] = useState([]);
  const [employeeTotal, setEmployeeTotal] = useState(0);
  const [employeeTotalPages, setEmployeeTotalPages] = useState(0);
  const [employeeLoading, setEmployeeLoading] = useState(false);
  const [employeeSaving, setEmployeeSaving] = useState(false);
  const [employeeError, setEmployeeError] = useState('');
  const [employeeCreateLogin, setEmployeeCreateLogin] = useState(false);
  const [employeeLoginUsername, setEmployeeLoginUsername] = useState('');
  const [employeeLoginPassword, setEmployeeLoginPassword] = useState('');
  const employeeSubmitLock = useRef(false);
  const [employeeRoleIds, setEmployeeRoleIds] = useState([]);
  const [employeeAccountOptions, setEmployeeAccountOptions] = useState({ branches: [], departments: [], roles: [] });
  const [employeeAccountOptionsLoading, setEmployeeAccountOptionsLoading] = useState(false);
  const [employeeAccountOptionsError, setEmployeeAccountOptionsError] = useState('');
  const [employeeAccountOptionsRequest, setEmployeeAccountOptionsRequest] = useState(0);
  const [employeeBranchId, setEmployeeBranchId] = useState('');
  const [employeeDepartmentId, setEmployeeDepartmentId] = useState('');
  const [employeeLoginTarget, setEmployeeLoginTarget] = useState(null);
  const [employeeLoginForm, setEmployeeLoginForm] = useState({ username: '', email: '', password: '', roleIds: [], branchId: '', departmentId: '' });
  const [employeeLoginError, setEmployeeLoginError] = useState('');
  const [employeeLoginSaving, setEmployeeLoginSaving] = useState(false);
  const employeeLoginSubmitLock = useRef(false);
  const [message, setMessage] = useState('');
  const [balanceForm, setBalanceForm] = useState(null);
  const [selectedBalanceId, setSelectedBalanceId] = useState('');
  const [balanceSearch, setBalanceSearch] = useState('');
  const [balanceStoreFilter, setBalanceStoreFilter] = useState('');
  const [attachments, setAttachments] = useState(moduleData.attachments || []);
  const fileInput = useRef(null);
  useEffect(() => {
    let active = true;
    setModuleSettingsLoading(true);
    setModuleSettingsError('');
    setRemoteModuleSetting(null);
    getCompanyModuleSettings().then(result => {
      if (!active) return;
      if (!Array.isArray(result?.items)) throw new Error('The server returned an invalid module settings response.');
      setRemoteModuleSetting(result.items.find(item => item.module_key === moduleKey) || null);
    }).catch(error => {
      if (!active) return;
      setModuleSettingsError(error.message || `Could not load saved ${definition.title.toLowerCase()} settings.`);
    }).finally(() => {
      if (active) setModuleSettingsLoading(false);
    });
    return () => { active = false; };
  }, [moduleKey, moduleSettingsRequest]);
  useEffect(() => {
    if (!isMasterModule) return undefined;
    let active = true;
    setMasterLoading(true);
    setMasterError('');
    getCompanyErpMasters(moduleKey, {
      page,
      pageSize: 8,
      search,
      searchField,
      status: statusFilter,
      sort: sortKey,
      order: sortDir
    }).then(result => {
      if (!active) return;
      setMasterRecords(result.items || []);
      setMasterTotal(Number(result.pagination?.total || 0));
      const totalPages = Math.max(1, Number(result.pagination?.totalPages || 0));
      if (page > totalPages) setPage(totalPages);
    }).catch(error => {
      if (!active) return;
      setMasterRecords([]);
      setMasterTotal(0);
      setMasterError(error.message);
    }).finally(() => {
      if (active) setMasterLoading(false);
    });
    return () => { active = false; };
  }, [isMasterModule, moduleKey, page, search, searchField, statusFilter, sortKey, sortDir, refreshVersion]);
  const isPartyModule = moduleKey === 'employee' || moduleKey === 'supplier' || moduleKey === 'customer';
  useEffect(() => {
    if (!isPartyModule) return undefined;
    let active = true;
    setEmployeeLoading(true);
    setEmployeeError('');
    getCompanyParties({
      partyType: moduleKey.toUpperCase(),
      page,
      pageSize: 8,
      search,
      searchField,
      status: statusFilter,
      sort: sortKey,
      order: sortDir
    }).then(result => {
      if (!active) return;
      setEmployeeRecords(result.items);
      setEmployeeTotal(Number(result.pagination.total || 0));
      const totalPages = Math.max(1, Number(result.pagination.totalPages || 0));
      setEmployeeTotalPages(Number(result.pagination.totalPages || 0));
      if (page > totalPages) setPage(totalPages);
    }).catch(error => {
      if (!active) return;
      setEmployeeRecords([]);
      setEmployeeTotal(0);
      setEmployeeTotalPages(0);
      setEmployeeError(error.message);
    }).finally(() => {
      if (active) setEmployeeLoading(false);
    });
    return () => { active = false; };
  }, [moduleKey, page, search, searchField, statusFilter, sortKey, sortDir, refreshVersion]);
  useEffect(() => {
    if (moduleKey !== 'employee') return undefined;
    let active = true;
    setEmployeeAccountOptionsLoading(true);
    setEmployeeAccountOptionsError('');
    getManagedUserOptions().then(result => {
      if (!active) return;
      setEmployeeAccountOptions({
        branches: result.branches || [],
        departments: result.departments || [],
        roles: (result.roles || []).filter(role => role.status === 'ACTIVE')
      });
    }).catch(error => {
      if (!active) return;
      setEmployeeAccountOptions({ branches: [], departments: [], roles: [] });
      setEmployeeAccountOptionsError(error.message || 'Could not load company account options.');
    }).finally(() => {
      if (active) setEmployeeAccountOptionsLoading(false);
    });
    return () => { active = false; };
  }, [moduleKey, employeeAccountOptionsRequest]);
  const property = {
    allowDuplicateName: false,
    categoryDepth: 3,
    defaultState: 'Active',
    defaultTax: 'VAT 15%',
    maintainCase: 'Original',
    defaultDocument: 'Standard',
    defaultUOM: 'Piece',
    requiredFields: 'Name, Category, State',
    ...(moduleData.property || {})
  };
  const idSetting = moduleData.idSetting || { prefix: definition.prefix, startingNumber: 1, digits: 5, separator: '-', mode: 'Automatic' };
  const categories = moduleData.categories || defaultCategories[moduleKey].map((name, index) => ({ id: `${moduleKey}-CAT-${index + 1}`, code: `CAT-${index + 1}`, name, parent: '', description: '', state: 'Active', createdDate: new Date().toISOString().slice(0, 10) }));
  const configuredWorkflow = moduleData.workflow || { user: 'SYSTEM ADMIN', role: 'System Administrator', view: true, create: true, edit: true, delete: true, approve: true, export: true, print: true };
  const currentUsername = getSession()?.username;
  const workflow = {
    ...configuredWorkflow,
    view: configuredWorkflow.view && hasPermission(currentUsername, moduleKey, 'view'),
    create: configuredWorkflow.create && hasPermission(currentUsername, moduleKey, 'create'),
    edit: configuredWorkflow.edit && hasPermission(currentUsername, moduleKey, 'edit'),
    delete: configuredWorkflow.delete && hasPermission(currentUsername, moduleKey, 'delete'),
    approve: configuredWorkflow.approve && hasPermission(currentUsername, moduleKey, 'approve'),
    export: configuredWorkflow.export && hasPermission(currentUsername, moduleKey, 'export'),
    print: configuredWorkflow.print && hasPermission(currentUsername, moduleKey, 'print'),
    manage: hasPermission(currentUsername, moduleKey, 'manage'),
    configure: hasPermission(currentUsername, moduleKey, 'configure')
  };
  const visibleTabs = tabs;
  const fieldFormats = moduleData.fieldFormats || { code: { visible: true, width: 110, align: 'left', search: true, format: 'Text' }, name: { visible: true, width: 180, align: 'left', search: true, format: 'Text' }, category: { visible: true, width: 130, align: 'left', search: true, format: 'Text' }, state: { visible: true, width: 90, align: 'center', search: true, format: 'Text' } };

  const persistModule = async (patch, successMessage = '') => {
    const configurationKeys = ['property', 'categories'];
    const savesServerConfiguration = configurationKeys.some(key => Object.prototype.hasOwnProperty.call(patch, key));
    if (savesServerConfiguration && !workflow.configure) {
      setMessage('You do not have permission to configure this module.');
      return false;
    }
    if (savesServerConfiguration && moduleSettingsError) {
      setMessage(`Cannot save settings because the current server configuration failed to load: ${moduleSettingsError}`);
      return false;
    }
    if (savesServerConfiguration && !moduleSettingsLoading) {
      setModuleSettingsSaving(true);
      setMessage('');
      try {
        const configuration = { ...(remoteModuleSetting?.configuration || {}) };
        ['property', 'categories'].forEach(key => {
          if (configuration[key] === undefined && moduleData[key] !== undefined) configuration[key] = moduleData[key];
        });
        Object.assign(configuration, patch);
        const result = await updateCompanyModuleSetting(moduleKey, {
          enabled: remoteModuleSetting?.enabled ?? true,
          configuration
        });
        if (!result?.item || result.item.module_key !== moduleKey) {
          throw new Error('The server did not confirm the saved module settings.');
        }
        setRemoteModuleSetting(result.item);
        const current = getData();
        const systemLibrary = current.systemLibrary || {};
        const existing = systemLibrary[moduleKey] || {};
        current.systemLibrary = { ...systemLibrary, [moduleKey]: { ...existing, ...patch } };
        saveData(current);
        setRefreshVersion(version => version + 1);
        if (successMessage) setMessage(successMessage);
        return true;
      } catch (error) {
        setMessage(error.message || `Could not save ${definition.title.toLowerCase()} settings.`);
        return false;
      } finally {
        setModuleSettingsSaving(false);
      }
    }
    if (savesServerConfiguration) {
      setMessage('Wait for the saved server configuration to finish loading before saving.');
      return false;
    }
    const current = getData();
    const systemLibrary = current.systemLibrary || {};
    const existing = systemLibrary[moduleKey] || {};
    current.systemLibrary = { ...systemLibrary, [moduleKey]: { ...existing, ...patch } };
    saveData(current);
    setRefreshVersion(version => version + 1);
    return true;
  };

  const records = useMemo(
    () => isMasterModule ? masterRecords : isPartyModule ? employeeRecords : data[definition.section] || [],
    [data, definition.section, employeeRecords, isMasterModule, isPartyModule, masterRecords]
  );
  const activeCategories = categories.filter(category =>
    String(category.state || 'Active').toLowerCase() !== 'inactive'
  );
  const getCategoryById = categoryId => activeCategories.find(category =>
    String(category.id) === String(categoryId)
  );
  const getCategoryBySelection = (record = {}) => getCategoryById(record.categoryId)
    || activeCategories.find(category => category.name === record.categoryName || category.name === record.category)
    || null;
  const selectedEmployeeCategory = moduleKey === 'employee'
    ? getCategoryBySelection(editing || {})
    : null;
  const isUserEmployeeCategory = Boolean(selectedEmployeeCategory && (
    String(selectedEmployeeCategory.code || '').trim().toUpperCase() === 'USER'
    || String(selectedEmployeeCategory.name || '').trim().toUpperCase() === 'USER'
  ));
  const newRecord = () => {
    const defaults = { ...definition.defaults };
    if (moduleKey === 'employee') {
      const defaultCategory = activeCategories.find(category =>
        String(category.name).trim().toLowerCase() === 'full-time employee'
      ) || activeCategories[0];
      defaults.categoryId = defaultCategory?.id || '';
      defaults.categoryCode = defaultCategory?.code || '';
      defaults.categoryName = defaultCategory?.name || '';
      defaults.category = defaultCategory?.name || '';
    }
    if (moduleKey === 'item' || moduleKey === 'product') {
      const preferredUom = activeUomRecords.find(unit => unit.name === property.defaultUOM)?.name;
      defaults.uom = preferredUom || activeUomNames[0] || '';
    }
    setBeginningBalance({ quantity: '', unitCost: '' });
    if (idSetting.mode === 'Manual') {
      setEditing({ ...defaults, code: '' });
    } else {
      setEditing({ ...defaults, code: makeId(idSetting.prefix, idSetting, definition.section) });
    }
  };
  const openNewRecord = () => {
    if (!workflow.create) { setMessage('You do not have permission to create records.'); return; }
    newRecord();
    setPartyType(definition.defaults.partyType || 'Personal');
    setSubTab('General');
    setMainTab('Entry');
    setMessage('');
  };

  const normalizedRecord = (record) => {
    const next = { ...record };
    if (moduleKey === 'employee') {
      const legacyName = [next.firstName, next.middleName, next.lastName].filter(Boolean).join(' ');
      next.fullName = String(next.fullName ?? next.name ?? legacyName).trim();
      next.name = next.fullName;
    }
    if (moduleKey === 'customer' || moduleKey === 'supplier') {
      next.name = next.partyType === 'Organizational' ? next.organizationName : [next.firstName, next.middleName, next.lastName].filter(Boolean).join(' ');
      next.phone = next.mobilePhone || next.phone || '';
      next.customerType = next.supplierType = next.partyType;
    }
    if (next.name && property.maintainCase === 'Uppercase') next.name = next.name.toUpperCase();
    if (next.name && property.maintainCase === 'Lowercase') next.name = next.name.toLowerCase();
    return next;
  };

  const saveRecord = async (event) => {
    event.preventDefault();
    if (!workflow.create && !editing?.id) { setMessage('You do not have permission to create records.'); return; }
    if (editing?.id && !workflow.edit) { setMessage('You do not have permission to edit records.'); return; }
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    const wasExisting = Boolean(editing?.id);
    const isItemOrProduct = moduleKey === 'item' || moduleKey === 'product';
    const openingQuantityValue = beginningBalance.quantity;
    const openingUnitCostValue = beginningBalance.unitCost;
    const latestData = getData();
    delete form.beginningQuantity;
    delete form.beginningUnitCost;
    const personalRegistration = ['customer', 'supplier'].includes(moduleKey) && partyType === 'Personal';
    let record = normalizedRecord({ ...editing, ...form, partyType });
    if (isItemOrProduct) record.trackInventory = form.trackInventory === 'on';
    delete record.password;
    delete record.accountPassword;
    delete record.initialPassword;
    delete record.confirmPassword;
    if (moduleKey === 'employee') {
      const selectedCategory = getCategoryById(form.categoryId)
        || getCategoryBySelection(record);
      if (selectedCategory) {
        record.categoryId = selectedCategory.id;
        record.categoryCode = selectedCategory.code || '';
        record.categoryName = selectedCategory.name || '';
        record.category = selectedCategory.name || '';
      }
    }
    if (!record.code) record.code = makeId(idSetting.prefix, idSetting, definition.section);
    if (moduleKey === 'employee' && !String(record.fullName || '').trim()) {
      setMessage('Full Name is required.');
      return;
    }
    if (personalRegistration && !String(record.firstName || '').trim()) {
      setMessage('First Name is required.');
      return;
    }
    if (!record.name && !record.fullName && !record.organizationName) {
      setMessage(moduleKey === 'employee'
        ? 'Full Name is required.'
        : 'Name is required.');
      return;
    }
    if (isItemOrProduct) {
      if (openingQuantityValue !== '' || openingUnitCostValue !== '') {
        setMessage('Beginning balances are not yet connected to the database-backed inventory workflow.');
        return;
      }
    }
    const duplicateName = record.name || record.fullName || record.organizationName;
    if (!isMasterModule && moduleKey !== 'employee' && !property.allowDuplicateName && duplicateName) {
      const duplicate = records.find(row => {
        const existingName = row.name || row.fullName || row.organizationName;
        return existingName?.toString().toLowerCase() === duplicateName.toString().toLowerCase() && row.id !== record.id;
      });
      if (duplicate) { setMessage('Duplicate name is not allowed.'); return; }
    }
    if (moduleKey === 'employee') {
      if (employeeSubmitLock.current) return;
      if (!wasExisting && employeeCreateLogin) {
        const email = String(record.email || '').trim();
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          setMessage('Enter a valid employee email address to create a login account.');
          return;
        }
        if (employeeLoginUsername.trim().length < 3) {
          setMessage('Username must be at least 3 characters.');
          return;
        }
        if (employeeLoginPassword.length < 12 || !/[A-Z]/.test(employeeLoginPassword)
          || !/[a-z]/.test(employeeLoginPassword) || !/\d/.test(employeeLoginPassword)
          || !/[^A-Za-z0-9]/.test(employeeLoginPassword)) {
          setMessage('Password must be at least 12 characters and include uppercase, lowercase, a number, and a symbol.');
          return;
        }
        if (!employeeRoleIds.length) {
          setMessage('Select at least one active company role for this employee account.');
          return;
        }
        if (employeeAccountOptionsError || employeeAccountOptionsLoading) {
          setMessage('Wait for company account options to load successfully before creating the login.');
          return;
        }
      }
      employeeSubmitLock.current = true;
      setEmployeeSaving(true);
      setMessage('');
      try {
        let saved;
        if (wasExisting) {
          saved = await updateCompanyParty(record.id, record);
        } else {
          const response = await createCompanyEmployee({
            code: record.code || undefined,
            name: record.fullName || record.name,
            fullName: record.fullName || record.name,
            email: record.email?.trim().toLowerCase() || undefined,
            phone: record.mobilePhone || record.phone || undefined,
            mobilePhone: record.mobilePhone || undefined,
            department: record.department || undefined,
            position: record.position || undefined,
            branchId: employeeBranchId || null,
            departmentId: employeeDepartmentId || null,
            status: record.state === 'Inactive' ? 'INACTIVE' : 'ACTIVE',
            createLogin: employeeCreateLogin,
            username: employeeCreateLogin ? employeeLoginUsername.trim() : undefined,
            password: employeeCreateLogin ? employeeLoginPassword : undefined,
            roleIds: employeeCreateLogin ? employeeRoleIds : undefined
          });
          saved = response.data;
          if (response.account) {
            setMessage(`Employee and login account saved successfully.`);
          }
        }
        setSelectedRecord(saved);
        setViewingRecord(null);
        setEditing(null);
        setMainTab('Window');
        setPage(1);
        setRefreshVersion(version => version + 1);
        if (!employeeCreateLogin || wasExisting) setMessage(`${definition.title} saved successfully.`);
        setEmployeeCreateLogin(false);
        setEmployeeLoginUsername('');
        setEmployeeLoginPassword('');
        setEmployeeRoleIds([]);
      } catch (error) {
        setMessage(error.requestId ? `${error.message} Reference: ${error.requestId}` : error.message);
      } finally {
        employeeSubmitLock.current = false;
        setEmployeeSaving(false);
      }
      return;
    }
    record.id = record.id || record.code || generateBusinessId(definition.prefix, definition.section);
    record.reference = record.reference || record.code;
    record.date = record.date || record.registrationDate || new Date().toISOString().slice(0, 10);
    if (moduleKey === 'supplier' || moduleKey === 'customer') {
      const partyType = moduleKey.toUpperCase();
      const displayName = record.organizationName || record.fullName || record.name || [record.firstName, record.middleName, record.lastName].filter(Boolean).join(' ');
      const payload = {
        ...record,
        partyType,
        name: displayName,
        status: record.state || record.status || 'Active'
      };
      setEmployeeSaving(true);
      setMessage('');
      try {
        const saved = wasExisting
          ? await updateCompanyParty(record.id, payload)
          : await createCompanyParty(payload);
        setSelectedRecord(saved);
        setViewingRecord(null);
        setEditing(null);
        setMainTab('Window');
        setPage(1);
        setRefreshVersion(version => version + 1);
        setMessage(`${definition.title} saved to Neon PostgreSQL successfully.`);
      } catch (error) {
        setMessage(error.requestId ? `${error.message} Reference: ${error.requestId}` : error.message);
      } finally {
        setEmployeeSaving(false);
      }
      return;
    }
    if (isMasterModule) {
      const payload = {
        code: record.code,
        name: record.name,
        description: record.description || '',
        categoryName: record.category || record.categoryName || '',
        unitName: record.uom || record.unit || '',
        sellingPrice: record.sellingPrice === '' ? null : record.sellingPrice,
        purchasePrice: record.cost === '' ? null : record.cost,
        trackInventory: moduleKey === 'service' ? false : record.trackInventory !== false,
        status: record.state || record.status || 'Active',
        barcode: record.barcode || '',
        tax: record.tax || '',
        priceType: record.priceType || '',
        localCode: record.localCode || '',
        internationalCode: record.internationalCode || ''
      };
      setMasterSaving(true);
      setMessage('');
      try {
        const result = wasExisting
          ? await updateCompanyErpMaster(moduleKey, record.id, payload)
          : await createCompanyErpMaster(moduleKey, payload);
        setSelectedRecord(result.item);
        setViewingRecord(null);
        setEditing(null);
        setMainTab('Window');
        setPage(1);
        setRefreshVersion(version => version + 1);
        setMessage(`${definition.title} saved successfully.`);
      } catch (error) {
        setMessage(error.message);
      } finally {
        setMasterSaving(false);
      }
      return;
    }
    if (isItemOrProduct) {
      const nextData = { ...latestData };
      const currentRecords = latestData[definition.section] || [];
      if (!wasExisting && currentRecords.some(row =>
        row.id === record.id
        || String(row.code || '').trim().toLowerCase() === String(record.code || '').trim().toLowerCase()
      )) {
        setMessage('An item/product with this code already exists.');
        return;
      }
      nextData[definition.section] = record.id && currentRecords.some(row => row.id === record.id)
        ? currentRecords.map(row => row.id === record.id ? record : row)
        : [record, ...currentRecords];
      if (!wasExisting && openingQuantityValue !== '' && openingUnitCostValue !== '') {
        const quantity = Number(openingQuantityValue);
        const unitCost = Number(openingUnitCostValue);
        const selectedStore = findStoreByIdentity(latestData.stores || [], record.storeId);
        if (!selectedStore) {
          setMessage('The selected store is no longer available. Refresh and try again.');
          return;
        }
        const storeName = selectedStore.name || selectedStore.code || selectedStore.id;
        const normalizeIdentity = value => String(value || '').trim().toLowerCase();
        const duplicateOpeningBalance = (latestData.openingBalances || []).some(balance => {
          if (balance.itemType && balance.itemType !== moduleKey) return false;
          const itemMatches = balance.itemId
            ? balance.itemId === record.id
            : [record.id, record.code, record.name].some(value =>
              value && normalizeIdentity(value) === normalizeIdentity(balance.item)
            );
          if (!itemMatches) return false;
          const balanceStore = findStoreByIdentity(latestData.stores || [], balance.storeId || balance.store);
          const storeMatchesSelected = balanceStore
            ? balanceStore.id === selectedStore.id
            : [selectedStore.id, selectedStore.code, selectedStore.name].some(value =>
              value && normalizeIdentity(value) === normalizeIdentity(balance.storeId || balance.store)
            );
          return storeMatchesSelected;
        });
        if (duplicateOpeningBalance) {
          setMessage('A beginning balance already exists for this item and store.');
          return;
        }
        const balanceId = generateReferenceNumber('BAL');
        const openingBalance = {
          id: balanceId,
          reference: balanceId,
          item: record.name || record.code,
          itemId: record.id,
          itemType: moduleKey,
          store: storeName,
          storeId: selectedStore.id || selectedStore.code || selectedStore.name,
          date: new Date().toISOString().slice(0, 10),
          balanceDate: new Date().toISOString().slice(0, 10),
          quantity,
          beginningQuantity: quantity,
          uom: record.uom || '',
          unitCost,
          totalCost: quantity * unitCost,
          totalBeginningValue: quantity * unitCost
        };
        const stockBalances = (latestData.stockBalances || []).map(balance => ({ ...balance }));
        if (!applyInventoryDelta(stockBalances, record, selectedStore, quantity, quantity * unitCost, latestData.stores || [])) {
          setMessage('The beginning balance could not be applied to inventory.');
          return;
        }
        const closingBalance = stockBalances.find(balance =>
          balance.itemId === record.id && storeMatches(balance.store, selectedStore)
        );
        nextData.openingBalances = [openingBalance, ...(latestData.openingBalances || [])];
        nextData.stockBalances = stockBalances;
        nextData.stockMovements = [{
          id: generateReferenceNumber('MOV'),
          date: openingBalance.date,
          reference: balanceId,
          item: record.name || record.code,
          itemId: record.id,
          itemType: moduleKey,
          uom: record.uom || '',
          store: storeName,
          storeId: openingBalance.storeId,
          description: 'Beginning balance',
          received: quantity,
          issued: 0,
          balance: Number(closingBalance?.quantity || 0)
        }, ...(latestData.stockMovements || [])];
      }
      saveData(nextData);
    } else {
      updateData(definition.section, list => {
        const rows = list || [];
        return record.id && rows.some(row => row.id === record.id) ? rows.map(row => row.id === record.id ? record : row) : [record, ...rows];
      });
    }
    logActivity(`${wasExisting ? 'Updated' : 'Created'} ${definition.title} record`, definition.title, wasExisting ? 'Update' : 'Create', record.code);
    setMessage(`${definition.title} saved successfully.`);
    setSelectedRecord(record);
    setEditing(null);
    setMainTab('Window');
    setRefreshVersion(version => version + 1);
  };

  const restoreEmployeeLogin = async record => {
    const recordName = record.name || record.fullName || record.code;
    if (!window.confirm(`Restore company login access for ${recordName}?`)) return;
    setEmployeeSaving(true);
    setMessage('');
    try {
      const updatedRecord = await setCompanyPartyStatus(record.id, 'ACTIVE');
      setRefreshVersion(version => version + 1);
      setMessage(updatedRecord.loginAccountLinked
        ? 'Employee is active and linked login access has been restored. The existing password is unchanged.'
        : 'Employee is active, but no login account is linked. A company login account must be created before sign-in.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setEmployeeSaving(false);
    }
  };

  const openEmployeeLoginForm = record => {
    if (!workflow.edit) {
      setMessage('You do not have permission to create an employee login account.');
      return;
    }
    setMessage('');
    setEmployeeLoginTarget(record);
    setEmployeeLoginForm({
      username: '',
      email: String(record.email || '').trim(),
      password: '',
      roleIds: [],
      branchId: '',
      departmentId: ''
    });
    setEmployeeLoginError('');
  };

  const closeEmployeeLoginForm = () => {
    if (employeeLoginSaving) return;
    setEmployeeLoginTarget(null);
    setEmployeeLoginForm({ username: '', email: '', password: '', roleIds: [], branchId: '', departmentId: '' });
    setEmployeeLoginError('');
  };

  const submitEmployeeLogin = async event => {
    event.preventDefault();
    if (!employeeLoginTarget || employeeLoginSubmitLock.current) return;
    const { username, email, password, roleIds, branchId, departmentId } = employeeLoginForm;
    if (employeeAccountOptionsLoading || employeeAccountOptionsError) {
      setEmployeeLoginError('Wait for company branches, departments, and roles to load before creating the login.');
      return;
    }
    if (username.trim().length < 3) {
      setEmployeeLoginError('Username must be at least 3 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setEmployeeLoginError('Enter a valid email address for this login.');
      return;
    }
    if (password.length < 12 || !/[A-Z]/.test(password) || !/[a-z]/.test(password)
      || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      setEmployeeLoginError('Password must be at least 12 characters and include uppercase, lowercase, a number, and a symbol.');
      return;
    }
    if (!roleIds.length) {
      setEmployeeLoginError('Select at least one active company role for this employee.');
      return;
    }

    employeeLoginSubmitLock.current = true;
    setEmployeeLoginSaving(true);
    setEmployeeLoginError('');
    try {
      const result = await createEmployeeLoginAccount(employeeLoginTarget.id, {
        username: username.trim(),
        email: email.trim().toLowerCase(),
        password,
        roleIds,
        branchId: branchId || null,
        departmentId: departmentId || null
      });
      if (!result?.success || !result.data?.companyMembershipId) {
        throw new Error('The server did not confirm the employee login account.');
      }
      setEmployeeLoginTarget(null);
      setEmployeeLoginForm({ username: '', email: '', password: '', roleIds: [], branchId: '', departmentId: '' });
      setRefreshVersion(version => version + 1);
      setMessage('Login account created successfully. The employee can sign in using the company CVC, chosen username, and initial password.');
    } catch (error) {
      setEmployeeLoginError(error.requestId ? `${error.message} Reference: ${error.requestId}` : error.message);
    } finally {
      employeeLoginSubmitLock.current = false;
      setEmployeeLoginSaving(false);
    }
  };

  const deleteRecord = async (record) => {
    if (isMasterModule || moduleKey === 'employee' ? !workflow.edit : !workflow.delete) {
      setMessage(isMasterModule || moduleKey === 'employee'
        ? 'You do not have permission to change record status.'
        : 'You do not have permission to delete records.');
      return;
    }
    const recordName = record.name || record.fullName || record.organizationName || record.code;
    if (isMasterModule) {
      const nextStatus = String(record.state || record.status).toLowerCase() === 'inactive' ? 'ACTIVE' : 'INACTIVE';
      const action = nextStatus === 'ACTIVE' ? 'activate' : 'deactivate';
      if (!window.confirm(`${action === 'activate' ? 'Activate' : 'Deactivate'} ${recordName}?`)) return;
      setMasterSaving(true);
      setMessage('');
      try {
        await setCompanyErpMasterStatus(moduleKey, record.id, nextStatus);
        setSelectedRecord(null);
        setViewingRecord(null);
        setRefreshVersion(version => version + 1);
        setMessage(`${definition.title} ${action}d successfully.`);
      } catch (error) {
        setMessage(error.message);
      } finally {
        setMasterSaving(false);
      }
      return;
    }
    if (isPartyModule) {
      const nextStatus = String(record.state || record.status).toLowerCase() === 'inactive' ? 'ACTIVE' : 'INACTIVE';
      const action = nextStatus === 'ACTIVE' ? 'activate' : 'deactivate';
      if (!window.confirm(`${action === 'activate' ? 'Activate' : 'Deactivate'} ${recordName}?`)) return;
      setEmployeeSaving(true);
      setMessage('');
      try {
        const updatedRecord = await setCompanyPartyStatus(record.id, nextStatus);
        setSelectedRecord(null);
        setViewingRecord(null);
        setRefreshVersion(version => version + 1);
        setMessage(nextStatus === 'ACTIVE'
          ? updatedRecord.loginAccountLinked
            ? 'Employee activated and linked login access re-enabled. The existing password is unchanged.'
            : 'Employee activated, but no login account is linked. Create a login account before the employee can sign in.'
          : updatedRecord.loginAccountLinked
            ? 'Employee deactivated and linked login access disabled.'
            : 'Employee deactivated. No login account was linked.');
      } catch (error) {
        setMessage(error.message);
      } finally {
        setEmployeeSaving(false);
      }
      return;
    }
    if (!window.confirm(`Delete ${recordName}?`)) return;
    updateData(definition.section, list => (list || []).filter(row => row.id !== record.id));
    logActivity(`Deleted ${definition.title} record`, definition.title, 'Delete', record.code);
    setEditing(null);
    setViewingRecord(null);
    setSelectedRecord(null);
    setRefreshVersion(version => version + 1);
    setMessage(`${definition.title} deleted successfully.`);
  };

  const handleAttachment = (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    const readers = files.map(file => new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve({ id: generateReferenceNumber('ATT'), name: file.name, type: file.type || 'Document', size: file.size, uploadDate: new Date().toISOString().slice(0, 10), data: reader.result });
      reader.readAsDataURL(file);
    }));
    Promise.all(readers).then(items => {
      const next = [...items, ...attachments];
      setAttachments(next);
      persistModule({ attachments: next });
      setMessage(`${items.length} attachment(s) uploaded.`);
    });
  };

  const downloadAttachment = (attachment) => {
    const link = document.createElement('a');
    link.href = attachment.data;
    link.download = attachment.name;
    link.click();
  };

  const storeOptions = (data.stores || [])
    .filter(store => String(store.status || 'Active').toLowerCase() !== 'inactive')
    .map(store => ({ id: store.id || store.code || store.name, name: store.name || store.code || store.id }))
    .filter(store => store.id && store.name);
  const itemStoreOptions = editing?.storeId && !storeOptions.some(store => store.id === editing.storeId)
    ? [...storeOptions, ...((data.stores || []).filter(store =>
      [store.id, store.code, store.name].includes(editing.storeId)
    ).map(store => ({ id: store.id || store.code || store.name, name: store.name || store.code || store.id })))]
    : storeOptions;
  const registeredOpeningBalance = editing?.id && (data.openingBalances || []).find(balance => {
    if (balance.itemType && balance.itemType !== moduleKey) return false;
    const itemMatches = balance.itemId
      ? balance.itemId === editing.id
      : [editing.id, editing.code, editing.name].some(value =>
        value != null && String(value).trim().toLowerCase() === String(balance.item || '').trim().toLowerCase()
      );
    if (!itemMatches) return false;
    const balanceStore = findStoreByIdentity(data.stores || [], balance.storeId || balance.store);
    const selectedStore = findStoreByIdentity(data.stores || [], editing.storeId);
    return selectedStore ? balanceStore?.id === selectedStore.id : true;
  });
  const balanceItemFor = row => records.find(item =>
    (row.itemId && item.id === row.itemId)
    || (!row.itemId && [item.id, item.code, item.name].some(value =>
      value != null && String(value).trim().toLowerCase() === String(row.item || '').trim().toLowerCase()
    ))
  );
  const itemBalances = (data.openingBalances || []).filter(row =>
    row.itemType ? row.itemType === moduleKey : Boolean(balanceItemFor(row))
  );
  const balanceStoreFor = row => findStoreByIdentity(data.stores || [], row.storeId || row.store);
  const visibleBalanceRows = itemBalances.filter(row => {
    const store = balanceStoreFor(row);
    const item = balanceItemFor(row);
    const searchText = [
      item?.name, item?.code, row.item,
      row.store, store?.name, row.remark, row.description
    ].filter(Boolean).join(' ').toLowerCase();
    return (!balanceStoreFilter || (store?.id || row.storeId || row.store) === balanceStoreFilter)
      && (!balanceSearch || searchText.includes(balanceSearch.toLowerCase()));
  });
  const selectedBalance = itemBalances.find(row => row.id === selectedBalanceId);
  const applyInventoryDelta = (stockBalances, item, store, quantityDelta, valueDelta, stores = data.stores || []) => {
    const itemValues = [item.id, item.code, item.name].filter(Boolean).map(value => String(value).trim().toLowerCase());
    const index = stockBalances.findIndex(balance => {
      if (balance.itemType && balance.itemType !== moduleKey) return false;
      const sameItem = balance.itemId
        ? balance.itemId === item.id
        : itemValues.includes(String(balance.item || '').trim().toLowerCase());
      const balanceStore = findStoreByIdentity(stores, balance.storeId || balance.store);
      const sameStore = balanceStore
        ? storeMatches(store.id || store.code || store.name, balanceStore)
        : [store.id, store.code, store.name].filter(Boolean).some(value =>
          String(value).trim().toLowerCase() === String(balance.store || '').trim().toLowerCase()
        );
      return sameItem && sameStore;
    });
    if (index < 0) {
      if (quantityDelta < 0) return false;
      if (quantityDelta > 0) stockBalances.push({
        id: generateReferenceNumber('BAL'),
        item: item.name || item.code,
        itemId: item.id,
        itemType: moduleKey,
        store: store.name || store.code || store.id,
        storeId: store.id || store.code || store.name,
        quantity: quantityDelta,
        unitCost: valueDelta / quantityDelta,
        totalCost: valueDelta
      });
      return true;
    }
    const balance = stockBalances[index];
    const currentQuantity = Number(balance.quantity || 0);
    const nextQuantity = currentQuantity + quantityDelta;
    if (nextQuantity < -0.0000001) return false;
    const currentValue = Number.isFinite(Number(balance.totalCost))
      ? Number(balance.totalCost)
      : currentQuantity * Number(balance.unitCost || item.cost || 0);
    const nextValue = Math.max(0, currentValue + valueDelta);
    stockBalances[index] = {
      ...balance,
      item: item.name || item.code,
      itemId: item.id,
      itemType: moduleKey,
      store: store.name || store.code || store.id,
      storeId: store.id || store.code || store.name,
      quantity: Math.abs(nextQuantity) < 0.0000001 ? 0 : nextQuantity,
      unitCost: nextQuantity > 0 ? nextValue / nextQuantity : 0,
      totalCost: nextValue
    };
    return true;
  };
  const hasPostedInventoryMovements = (row, sourceData) => {
    const item = (sourceData[moduleKey === 'item' ? 'items' : 'products'] || []).find(candidate =>
      (row.itemId && candidate.id === row.itemId)
      || (!row.itemId && [candidate.id, candidate.code, candidate.name].some(value =>
        value != null && String(value).trim().toLowerCase() === String(row.item || '').trim().toLowerCase()
      ))
    );
    const store = findStoreByIdentity(sourceData.stores || [], row.storeId || row.store);
    if (!item || !store) return false;
    const openingReferences = new Set((sourceData.openingBalances || []).flatMap(balance =>
      [balance.reference, balance.id].filter(Boolean).map(String)
    ));
    return (sourceData.stockMovements || []).some(movement => {
      if (movement.itemType && movement.itemType !== moduleKey) return false;
      const movementItemMatches = movement.itemId
        ? movement.itemId === item.id
        : [item.id, item.code, item.name].some(value =>
          value != null && String(value).trim().toLowerCase() === String(movement.item || '').trim().toLowerCase()
        );
      const movementStore = findStoreByIdentity(sourceData.stores || [], movement.storeId || movement.store);
      const movementStoreMatches = movementStore
        ? storeMatches(store.id || store.code || store.name, movementStore)
        : [store.id, store.code, store.name].some(value =>
          value != null && String(value).trim().toLowerCase() === String(movement.store || '').trim().toLowerCase()
        );
      const description = String(movement.description || '').toLowerCase();
      const isOpeningMovement = openingReferences.has(String(movement.reference || ''))
        || description.startsWith('beginning balance');
      return movementItemMatches && movementStoreMatches && !isOpeningMovement;
    });
  };
  const openNewBalance = () => {
    if (!workflow.create) { setMessage('You do not have permission to create balances.'); return; }
    setSelectedBalanceId('');
    setBalanceForm({ itemId: '', storeId: '', beginningQuantity: '', unitCost: '', remark: '' });
    setMessage('');
  };
  const openSelectedBalance = () => {
    if (!selectedBalance) { setMessage('Select an opening balance to edit.'); return; }
    if (!workflow.edit) { setMessage('You do not have permission to edit balances.'); return; }
    const item = balanceItemFor(selectedBalance);
    const store = balanceStoreFor(selectedBalance);
    setBalanceForm({
      ...selectedBalance,
      itemId: selectedBalance.itemId || item?.id || '',
      storeId: selectedBalance.storeId || store?.id || '',
      beginningQuantity: String(selectedBalance.beginningQuantity ?? selectedBalance.quantity ?? ''),
      unitCost: String(selectedBalance.unitCost ?? ''),
      remark: selectedBalance.remark || selectedBalance.description || ''
    });
    setMessage('');
  };
  const saveBalance = event => {
    event.preventDefault();
    const isEditingBalance = Boolean(balanceForm?.id);
    if (isEditingBalance ? !workflow.edit : !workflow.create) {
      setMessage(`You do not have permission to ${isEditingBalance ? 'edit' : 'create'} balances.`);
      return;
    }
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (!form.itemId || !form.storeId || form.beginningQuantity === '' || form.unitCost === '') {
      setMessage('Select an item/product and store, and enter quantity and unit cost.');
      return;
    }
    const latestData = getData();
    const itemRecords = latestData[definition.section] || [];
    const previousBalance = (latestData.openingBalances || []).find(row => row.id === balanceForm?.id);
    const selectedItemRecord = findRecordByIdentity(itemRecords, form.itemId);
    const selectedStoreRecord = findStoreByIdentity(latestData.stores || [], form.storeId);
    if (!selectedItemRecord || !selectedStoreRecord) {
      setMessage('Select a registered item/product and store.');
      return;
    }
    if (String(selectedStoreRecord.status || 'Active').toLowerCase() === 'inactive') {
      const oldStore = previousBalance && findStoreByIdentity(latestData.stores || [], previousBalance.storeId || previousBalance.store);
      if (!oldStore || oldStore.id !== selectedStoreRecord.id) {
        setMessage('Select an active store.');
        return;
      }
    }
    const quantity = Number(form.beginningQuantity);
    const unitCost = Number(form.unitCost);
    if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(unitCost) || unitCost < 0) {
      setMessage('Beginning quantity and unit cost must be non-negative numbers.');
      return;
    }
    if (previousBalance && hasPostedInventoryMovements(previousBalance, latestData)) {
      setMessage('This opening balance has posted inventory movements and cannot be changed.');
      return;
    }

    const storeName = selectedStoreRecord.name || selectedStoreRecord.code || selectedStoreRecord.id;
    const sameIdentity = (left, right, sourceRecords) => {
      const leftRecord = findRecordByIdentity(sourceRecords, left);
      const rightRecord = findRecordByIdentity(sourceRecords, right);
      if (leftRecord && rightRecord) return leftRecord.id === rightRecord.id;
      return String(left || '').trim().toLowerCase() === String(right || '').trim().toLowerCase();
    };
    const duplicate = (latestData.openingBalances || []).find(row => {
      if (row.id === previousBalance?.id) return false;
      const sameItem = row.itemType && row.itemType !== moduleKey
        ? false
        : row.itemId
          ? row.itemId === selectedItemRecord.id
          : [selectedItemRecord.id, selectedItemRecord.code, selectedItemRecord.name].some(value =>
            value != null && String(value).trim().toLowerCase() === String(row.item || '').trim().toLowerCase()
          );
      const rowStore = findStoreByIdentity(latestData.stores || [], row.storeId || row.store);
      const sameStore = rowStore
        ? rowStore.id === selectedStoreRecord.id
        : sameIdentity(row.store, storeName, latestData.stores || []);
      return sameItem && sameStore;
    });
    if (duplicate) {
      setMessage('An opening balance already exists for this item/product and store. Edit that record instead.');
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const row = {
      ...previousBalance,
      id: previousBalance?.id || generateReferenceNumber('BAL'),
      reference: previousBalance?.reference || generateReferenceNumber('BAL'),
      item: selectedItemRecord.name || selectedItemRecord.code || selectedItemRecord.id,
      itemId: selectedItemRecord.id,
      itemType: moduleKey,
      store: storeName,
      storeId: selectedStoreRecord.id || selectedStoreRecord.code || selectedStoreRecord.name,
      date: previousBalance?.date || today,
      balanceDate: previousBalance?.balanceDate || previousBalance?.date || today,
      quantity,
      beginningQuantity: quantity,
      uom: selectedItemRecord.uom || selectedItemRecord.unit || '',
      unitCost,
      totalCost: quantity * unitCost,
      totalBeginningValue: quantity * unitCost,
      remark: String(form.remark || '').trim(),
      description: String(form.remark || '').trim()
    };

    const stockBalances = (latestData.stockBalances || []).map(balance => ({ ...balance }));
    const stockMovements = [...(latestData.stockMovements || [])];
    if (previousBalance) {
      const previousItem = (latestData[definition.section] || []).find(item => item.id === previousBalance.itemId)
        || findRecordByIdentity(itemRecords, previousBalance.item);
      const previousStore = findStoreByIdentity(latestData.stores || [], previousBalance.storeId || previousBalance.store);
      if (!previousItem || !previousStore) {
        setMessage('The existing balance item or store could not be found; inventory was not changed.');
        return;
      }
      const previousQuantity = Number(previousBalance.beginningQuantity ?? previousBalance.quantity ?? 0);
      const previousValue = previousQuantity * Number(previousBalance.unitCost || 0);
      if (!applyInventoryDelta(stockBalances, previousItem, previousStore, -previousQuantity, -previousValue, latestData.stores || [])
        || !applyInventoryDelta(stockBalances, selectedItemRecord, selectedStoreRecord, quantity, quantity * unitCost, latestData.stores || [])) {
        setMessage('The balance cannot be changed because it would reduce available inventory below zero.');
        return;
      }
      if (previousItem.id !== selectedItemRecord.id || previousStore.id !== selectedStoreRecord.id) {
        const oldClosing = stockBalances.find(balance =>
          balance.itemId === previousItem.id
          && storeMatches(balance.store, previousStore)
        );
        stockMovements.unshift({
          id: generateReferenceNumber('MOV'), date: today, reference: row.reference,
          item: previousItem.name || previousItem.code, itemId: previousItem.id,
          uom: previousItem.uom || previousItem.unit || '', store: previousStore.name,
          description: 'Beginning balance adjustment', received: 0, issued: previousQuantity,
          balance: Number(oldClosing?.quantity || 0)
        });
        const newClosing = stockBalances.find(balance =>
          balance.itemId === selectedItemRecord.id
          && storeMatches(balance.store, selectedStoreRecord)
        );
        stockMovements.unshift({
          id: generateReferenceNumber('MOV'), date: today, reference: row.reference,
          item: row.item, itemId: selectedItemRecord.id, uom: row.uom, store: storeName,
          description: 'Beginning balance adjustment', received: quantity, issued: 0,
          balance: Number(newClosing?.quantity || 0)
        });
      } else {
        const delta = quantity - previousQuantity;
        if (delta !== 0) {
          const closing = stockBalances.find(balance =>
            balance.itemId === selectedItemRecord.id
            && storeMatches(balance.store, selectedStoreRecord)
          );
          stockMovements.unshift({
            id: generateReferenceNumber('MOV'), date: today, reference: row.reference,
            item: row.item, itemId: selectedItemRecord.id, uom: row.uom, store: storeName,
            description: 'Beginning balance adjustment',
            received: delta > 0 ? delta : 0, issued: delta < 0 ? -delta : 0,
            balance: Number(closing?.quantity || 0)
          });
        }
      }
    } else {
      if (!applyInventoryDelta(stockBalances, selectedItemRecord, selectedStoreRecord, quantity, quantity * unitCost, latestData.stores || [])) {
        setMessage('The opening balance could not be applied to inventory.');
        return;
      }
      const closing = stockBalances.find(balance =>
        balance.itemId === selectedItemRecord.id
        && storeMatches(balance.store, selectedStoreRecord)
      );
      stockMovements.unshift({
        id: generateReferenceNumber('MOV'), date: today, reference: row.reference,
        item: row.item, itemId: selectedItemRecord.id, uom: row.uom, store: storeName,
        description: 'Beginning balance', received: quantity, issued: 0,
        balance: Number(closing?.quantity || 0)
      });
    }

    const nextData = { ...latestData };
    nextData.openingBalances = previousBalance
      ? (latestData.openingBalances || []).map(balance => balance.id === row.id ? row : balance)
      : [row, ...(latestData.openingBalances || [])];
    nextData.stockBalances = stockBalances;
    nextData.stockMovements = stockMovements;
    saveData(nextData);
    logActivity(`${previousBalance ? 'Updated' : 'Created'} ${definition.title.toLowerCase()} opening balance`, definition.title, previousBalance ? 'Update' : 'Create', row.reference);
    setBalanceForm(null);
    setSelectedBalanceId(row.id);
    setRefreshVersion(version => version + 1);
    setMessage('Opening balance saved successfully.');
  };
  const removeBalance = () => {
    if (!selectedBalance) { setMessage('Select an opening balance to delete.'); return; }
    if (!workflow.delete) { setMessage('You do not have permission to delete balances.'); return; }
    if (!window.confirm(`Delete the opening balance for ${selectedBalance.item} at ${selectedBalance.store}?`)) return;
    const latestData = getData();
    const row = (latestData.openingBalances || []).find(balance => balance.id === selectedBalance.id);
    if (!row) { setMessage('This opening balance no longer exists. Refresh and try again.'); return; }
    if (hasPostedInventoryMovements(row, latestData)) {
      setMessage('This opening balance has posted inventory movements and cannot be deleted.');
      return;
    }
    const item = (latestData[definition.section] || []).find(candidate => candidate.id === row.itemId)
      || findRecordByIdentity(latestData[definition.section] || [], row.item);
    const store = findStoreByIdentity(latestData.stores || [], row.storeId || row.store);
    if (!item || !store) { setMessage('The opening balance item or store could not be found.'); return; }
    const quantity = Number(row.beginningQuantity ?? row.quantity ?? 0);
    const value = quantity * Number(row.unitCost || 0);
    const stockBalances = (latestData.stockBalances || []).map(balance => ({ ...balance }));
    if (!applyInventoryDelta(stockBalances, item, store, -quantity, -value, latestData.stores || [])) {
      setMessage('This balance cannot be deleted because available inventory would become negative.');
      return;
    }
    const closing = stockBalances.find(balance =>
      balance.itemId === item.id && storeMatches(balance.store, store)
    );
    const today = new Date().toISOString().slice(0, 10);
    const nextData = { ...latestData };
    nextData.openingBalances = (latestData.openingBalances || []).filter(balance => balance.id !== row.id);
    nextData.stockBalances = stockBalances;
    nextData.stockMovements = [{
      id: generateReferenceNumber('MOV'), date: today, reference: row.reference || row.id,
      item: item.name || item.code, itemId: item.id, uom: item.uom || item.unit || '',
      store: store.name || store.code || store.id, description: 'Beginning balance removed',
      received: 0, issued: quantity, balance: Number(closing?.quantity || 0)
    }, ...(latestData.stockMovements || [])];
    saveData(nextData);
    logActivity(`Deleted ${definition.title.toLowerCase()} opening balance`, definition.title, 'Delete', row.reference || row.id);
    setBalanceForm(null);
    setSelectedBalanceId('');
    setRefreshVersion(version => version + 1);
    setMessage('Opening balance deleted successfully.');
  };

  const columns = documentColumns[moduleKey];
  const getColumnValue = (row, key) => {
    if (key === 'name') return row.name || row.fullName || row.organizationName || row.tradeName || '';
    if (key === 'partyType') return row.partyType || row.customerType || row.supplierType || '';
    if (key === 'mobilePhone') return row.mobilePhone || row.phone || row.officePhone || '';
    if (key === 'state') return row.state || row.status || 'Active';
    if (key === 'code') return row.code || row.id || '';
    if (key === 'uom') return row.uom || row.unit || '';
    return row[key] ?? '';
  };
  const documentRows = useMemo(() => {
    if (moduleKey === 'employee') return records;
    let rows = records.filter(row => {
      const status = row.state || row.status || '';
      const fieldValue = getColumnValue(row, searchField);
      return (!search || String(fieldValue).toLowerCase().includes(search.toLowerCase())) && (!statusFilter || status.toLowerCase() === statusFilter.toLowerCase());
    });
    rows = [...rows].sort((a, b) => String(getColumnValue(a, sortKey)).localeCompare(String(getColumnValue(b, sortKey))));
    return sortDir === 'desc' ? rows.reverse() : rows;
  }, [records, search, searchField, statusFilter, sortKey, sortDir]);
  const pageSize = 8;
  const pageCount = isMasterModule
    ? Math.max(1, Math.ceil(masterTotal / pageSize))
    : moduleKey === 'employee'
      ? Math.max(1, employeeTotalPages)
      : Math.max(1, Math.ceil(documentRows.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visibleRows = isMasterModule || moduleKey === 'employee'
    ? documentRows
    : documentRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const exportDocument = async (format) => {
    if (format === 'print') {
      if (!workflow.print) {
        setMessage('You do not have permission to print.');
        return;
      }
      window.print();
      return;
    }
    if (!workflow.export) {
      setMessage('You do not have permission to export.');
      return;
    }
    const header = columns.map(column => column.label);
    let rowsToExport = documentRows;
    if (isMasterModule) {
      try {
        rowsToExport = await getAllCompanyErpMasters(moduleKey, {
          search,
          searchField,
          status: statusFilter,
          sort: sortKey,
          order: sortDir
        });
      } catch (error) {
        setMessage(error.message);
        return;
      }
    } else if (moduleKey === 'employee') {
      try {
        rowsToExport = await getAllCompanyParties({
          partyType: 'EMPLOYEE',
          search,
          searchField,
          status: statusFilter,
          sort: sortKey,
          order: sortDir
        });
      } catch (error) {
        setMessage(error.message);
        return;
      }
    }
    const body = rowsToExport.map(row => columns.map(column => getColumnValue(row, column.key)));
    if (format === 'csv') {
      const csv = [header, ...body].map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a'); link.href = url; link.download = `${moduleKey}-document.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else if (format === 'xlsx') {
      let XLSX;
      try {
        XLSX = await import('xlsx');
      } catch (error) {
        console.error('Excel export module failed to load.', error);
        setMessage('Excel export could not be loaded. Please try again.');
        return;
      }
      const worksheet = XLSX.utils.aoa_to_sheet([header, ...body]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, definition.title);
      XLSX.writeFile(workbook, `${moduleKey}-document.xlsx`);
    } else if (format === 'pdf') {
      let jsPDF;
      let autoTable;
      try {
        [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
          import('jspdf'),
          import('jspdf-autotable')
        ]);
      } catch (error) {
        console.error('PDF export modules failed to load.', error);
        setMessage('PDF export could not be loaded. Please try again.');
        return;
      }
      const pdf = new jsPDF();
      pdf.text(`${definition.title} Document`, 14, 16);
      autoTable(pdf, { head: [header], body, startY: 22, styles: { fontSize: 8 }, headStyles: { fillColor: [23, 40, 59] } });
      pdf.save(`${moduleKey}-document.pdf`);
    }
    setMessage(`${definition.title} data exported.`);
  };

  const renderField = (name, label, type = 'text', options = [], placeholder, defaultValue) => {
    const itemRequired = ['item', 'product'].includes(moduleKey)
      && ['name', 'uom', 'category', 'tax', 'sellingPrice', 'priceType', 'state'].includes(name);
    const personalNameRequired = ['customer', 'supplier'].includes(moduleKey)
      && partyType === 'Personal'
      && name === 'firstName';
    const employeeFullNameRequired = moduleKey === 'employee' && name === 'fullName';
    const loginEmailRequired = moduleKey === 'employee' && employeeCreateLogin && name === 'email';
    const required = itemRequired || personalNameRequired || employeeFullNameRequired || loginEmailRequired;
    const nameGroupRequired = personalNameRequired || employeeFullNameRequired || loginEmailRequired;
    const fieldLabel = required
      ? <span className="item-registration-label">{label}<span className="required-asterisk" aria-hidden="true"> *</span></span>
      : nameGroupRequired
        ? <span className="people-registration-label">{label}<span className="required-asterisk" aria-hidden="true"> *</span></span>
      : label;
    return <label key={name}>{fieldLabel}
      {type === 'select'
        ? <select name={name} required={required} defaultValue={editing?.[name] ?? defaultValue ?? ''}>{options.map(option => <option key={option}>{option}</option>)}</select>
        : type === 'textarea'
          ? <textarea name={name} defaultValue={editing?.[name] ?? defaultValue ?? ''} />
          : <input name={name} type={type} required={required} defaultValue={editing?.[name] ?? defaultValue ?? ''} placeholder={placeholder} />}
    </label>;
  };
  const renderBarcodeField = () => (
    <label key="barcode">Barcode
      <span className="barcode-input-group">
        <input name="barcode" type="text" placeholder="Enter or scan barcode" defaultValue={editing?.barcode ?? ''} />
        <button type="button" className="barcode-scan-button" title="Scan Barcode" aria-label="Scan Barcode" disabled>
          <ScanBarcode aria-hidden="true" />
        </button>
      </span>
    </label>
  );

  const renderEntryForm = () => {
    const itemOrProduct = moduleKey === 'item' || moduleKey === 'product';
    const personalParty = (moduleKey === 'customer' || moduleKey === 'supplier') && partyType === 'Personal';
    const peopleRegistration = moduleKey === 'employee' || personalParty;
    const peopleRegistrationTitle = moduleKey === 'employee'
      ? 'Employee Registration'
      : `Personal ${definition.title} Registration`;
    const peopleRegistrationDescription = moduleKey === 'employee'
      ? 'Register a new employee in the system'
      : `Register an individual ${definition.title.toLowerCase()}`;
    const peopleRegistrationIcon = moduleKey === 'employee'
      ? <Users aria-hidden="true" />
      : moduleKey === 'supplier'
        ? <Handshake aria-hidden="true" />
        : <UserRound aria-hidden="true" />;
    const secondaryTabs = isMasterModule ? ['General']
      : moduleKey === 'employee' ? ['General', 'Address', 'Bank', 'Attached Documents', 'Career']
      : (moduleKey === 'customer' || moduleKey === 'supplier') ? ['General', 'Address', 'Bank', 'Attached Documents']
      : moduleKey === 'service' || (itemOrProduct && !editing?.id) ? ['General']
      : ['General', 'Balance', 'Attachment'];
    return <section className="library-section">
      {(moduleKey === 'customer' || moduleKey === 'supplier') && <label className="party-type-select">
        {definition.title} Type
        <select value={partyType} onChange={event => {
          const type = event.target.value;
          setPartyType(type);
          setEditing(current => current ? { ...current, partyType: type } : current);
        }}>
          <option value="Personal">Personal</option>
          <option value="Organizational">Organizational</option>
        </select>
      </label>}
      {secondaryTabs.length > 1 && <nav className="library-subtabs">{secondaryTabs.map(tab => <button key={tab} className={subTab === tab ? 'active' : ''} onClick={() => setSubTab(tab)}>{tab}</button>)}</nav>}
      {subTab === 'General' && <form className={`library-form${itemOrProduct ? ' item-registration-form' : ''}${peopleRegistration ? ' people-registration-form' : ''}`} onSubmit={saveRecord}>
        {peopleRegistration && <header className="people-registration-banner">
          <span className="people-registration-icon">{peopleRegistrationIcon}</span>
          <div><h2>{peopleRegistrationTitle}</h2><p>{peopleRegistrationDescription}</p></div>
        </header>}
        {itemOrProduct ? <>
          <section className="item-registration-card">
            <header className="item-registration-card-header">
              <span className="item-registration-section-icon"><Info aria-hidden="true" /></span>
              <h2>{definition.title} Information</h2>
            </header>
            <div className="form-grid item-registration-grid item-registration-info-grid">
              {renderField('code', 'Code')}
              {renderBarcodeField()}
              {renderField('name', `${definition.title} Name`, 'text', [], `Enter ${definition.title} Name`)}
              {renderField('uom', 'UOM', 'select', [...new Set([...activeUomNames, ...(editing?.uom && !activeUomNames.includes(editing.uom) ? [editing.uom] : [])])])}
              {renderField('category', 'Category', 'select', categories.filter(category => category.state !== 'Inactive').map(category => category.name))}
              {renderField('tax', 'Tax', 'select', ['VAT 15%', 'Zero Rated', 'Exempt', 'No Tax'])}
              {renderField('cost', 'Purchase Price', 'number')}
              {renderField('sellingPrice', 'Selling Price', 'number')}
              {renderField('priceType', 'Price Type', 'select', ['Before VAT', 'After VAT'])}
              {renderField('state', 'State', 'select', ['Active', 'Inactive'])}
              <label className="item-registration-label" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', paddingTop: '1.35rem' }}>
                <input
                  name="trackInventory"
                  type="checkbox"
                  defaultChecked={editing?.trackInventory !== false}
                  style={{ width: '18px', height: '18px', minHeight: '18px', padding: 0, margin: 0, flexShrink: 0, cursor: 'pointer', accentColor: '#84cc16' }}
                />
                <span>Track inventory</span>
              </label>
              {renderField('description', 'Description', 'textarea')}
            </div>
          </section>
          <p className="item-registration-note" role="status">
            Stock balances and opening-stock transactions will be enabled with the database-backed inventory phase.
          </p>
        </> : <div className={`form-grid${peopleRegistration ? ' people-registration-grid' : ''}`}>
          {!moduleKey ? null : renderField('code', 'Code')}
          {moduleKey === 'service' ? <>
            {renderField('name', 'Name')}
            {renderField('uom', 'UOM', 'select', [...new Set([...activeUomNames, ...(editing?.uom && !activeUomNames.includes(editing.uom) ? [editing.uom] : [])])])}
            {renderField('category', 'Category', 'select', categories.filter(category => category.state !== 'Inactive').map(category => category.name))}
            {renderField('tax', 'Tax', 'select', ['VAT 15%', 'Zero Rated', 'Exempt', 'No Tax'])}
            {renderField('cost', 'Cost', 'number')}
            {renderField('sellingPrice', 'Selling Price', 'number')}
            {renderField('priceType', 'Price Type', 'select', ['Before VAT', 'After VAT'])}
            {renderField('state', 'State', 'select', ['Active', 'Inactive'])}
            {renderField('description', 'Description', 'textarea')}
          </> : moduleKey === 'employee' ? <>
            {renderField('fullName', 'Full Name', 'text', [], "Enter the employee's full name", editing?.fullName || editing?.name || [editing?.firstName, editing?.middleName, editing?.lastName].filter(Boolean).join(' '))}
            {renderField('email', 'Email Address', 'email')}
            {renderField('department', 'Department', 'select', [...new Set([...getActiveDepartments(data), ...(editing?.department ? [editing.department] : [])])])}
            {renderField('position', 'Position')}
            <label>Category
              <select name="categoryId" required value={editing?.categoryId || ''} onChange={event => {
                const category = getCategoryById(event.target.value);
                setEditing(current => ({
                  ...current,
                  categoryId: category?.id || '',
                  categoryCode: category?.code || '',
                  categoryName: category?.name || '',
                  category: category?.name || ''
                }));
              }}>
                {activeCategories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            {renderField('dateOfBirth', 'Date of Birth', 'date')}
            {renderField('nationality', 'Nationality', 'select', ['Ethiopian', 'Kenyan', 'Djiboutian', 'Sudanese', 'International'])}
            {renderField('identificationType', 'Identification Type', 'select', ['Ethiopian National ID (Fayda)', 'Ethiopian Passport', 'Ethiopian ID Card', 'International Passport', 'Other Identification'])}
            {renderField('identificationNumber', 'Identification Number')}
            {renderField('state', 'State', 'select', ['Active', 'Inactive'])}
          </> : partyType === 'Personal' ? <>
            {renderField('title', 'Title', 'select', ['Mr.', 'Mrs.', 'Ms.', 'Dr.', 'Prof.'])}
            {renderField('firstName', 'First Name')}
            {renderField('middleName', 'Middle Name')}
            {renderField('lastName', 'Last Name')}
            {renderField('dateOfBirth', 'Date of Birth', 'date')}
            {renderField('identificationType', 'Identification Type', 'select', ['Ethiopian National ID (Fayda)', 'Ethiopian Passport', 'International Passport', 'Other'])}
            {renderField('identificationNumber', 'Identification Number')}
            {renderField('category', 'Category', 'select', activeCategories.map(category => category.name))}
            {renderField('state', 'State', 'select', ['Active', 'Inactive'])}
          </> : <>
            {renderField('organizationName', 'Organization Name')}
            {renderField('tradeName', 'Trade Name')}
            {renderField('organizationType', 'Organization Type', 'select', ['Sole Proprietorship', 'Private Limited Company (PLC)', 'Share Company', 'Partnership', 'Government Organization', 'Non-Governmental Organization (NGO)', 'Other'])}
            {renderField('businessRegistrationNumber', 'Business Registration Number')}
            {renderField('tinNumber', 'TIN Number')}
            {renderField('vatNumber', 'VAT Registration Number')}
            {renderField('contactPerson', 'Contact Person')}
            {renderField('email', 'Email', 'email')}
            {renderField('website', 'Website')}
            {renderField('category', 'Business Category', 'select', activeCategories.map(category => category.name))}
            {renderField('state', 'State', 'select', ['Active', 'Inactive'])}
          </>}
        </div>}
        {moduleKey === 'employee' && !editing?.id && <section className="item-registration-card employee-login-card">
          <header className="item-registration-card-header">
            <span className="item-registration-section-icon"><Users aria-hidden="true" /></span>
            <div><h2>Login Account</h2><p>Create a real company login account only when this employee needs system access.</p></div>
          </header>
          <label className="settings-checkboxes"><input type="checkbox" checked={employeeCreateLogin} onChange={event => setEmployeeCreateLogin(event.target.checked)} />Create login account for this employee</label>
          {employeeCreateLogin && <div className="form-grid" style={{ marginTop: '12px' }}>
            <label>Username<input required minLength={3} autoComplete="username" value={employeeLoginUsername} onChange={event => setEmployeeLoginUsername(event.target.value)} /></label>
            <label>Initial password<input required type="password" autoComplete="new-password" value={employeeLoginPassword} onChange={event => setEmployeeLoginPassword(event.target.value)} /><small>12+ characters with uppercase, lowercase, a number, and a symbol.</small></label>
            <label>Branch<select value={employeeBranchId} onChange={event => setEmployeeBranchId(event.target.value)}><option value="">No branch</option>{employeeAccountOptions.branches.map(branch => <option key={branch.id} value={branch.id} disabled={branch.status !== 'ACTIVE'}>{branch.branch_name}{branch.status !== 'ACTIVE' ? ' (Inactive)' : ''}</option>)}</select></label>
            <label>Department<select value={employeeDepartmentId} onChange={event => setEmployeeDepartmentId(event.target.value)}><option value="">No department</option>{employeeAccountOptions.departments.map(department => <option key={department.id} value={department.id} disabled={department.status !== 'ACTIVE'}>{department.department_name}{department.status !== 'ACTIVE' ? ' (Inactive)' : ''}</option>)}</select></label>
            <div className="employee-role-field">
              <span>Company role <b aria-hidden="true">*</b></span>
              <details className="employee-role-picker">
                <summary aria-label="Choose one or more company roles">
                  <span>{employeeRoleIds.length
                    ? employeeAccountOptions.roles.filter(role => employeeRoleIds.includes(role.id)).map(role => role.role_name).join(', ')
                    : 'Select company roles'}</span>
                </summary>
                <div className="employee-role-picker-options">
                  {employeeAccountOptions.roles.map(role => <label key={role.id}>
                    <input
                      type="checkbox"
                      checked={employeeRoleIds.includes(role.id)}
                      onChange={event => setEmployeeRoleIds(current => event.target.checked
                        ? [...current, role.id]
                        : current.filter(roleId => roleId !== role.id))}
                    />
                    <span>{role.role_name}</span>
                  </label>)}
                </div>
              </details>
              <small>Select one or more active company roles for this account.</small>
            </div>
          </div>}
          {employeeCreateLogin && employeeAccountOptionsLoading && <div className="page-loading" role="status">Loading branches, departments, and active company roles...</div>}
          {employeeCreateLogin && employeeAccountOptionsError && <div className="error-banner" role="alert">{employeeAccountOptionsError} <button type="button" onClick={() => setEmployeeAccountOptionsRequest(request => request + 1)}>Retry</button></div>}
          {employeeCreateLogin && !employeeAccountOptionsLoading && !employeeAccountOptionsError && employeeAccountOptions.roles.length === 0 && <div className="error-banner" role="alert">No active company roles are available. Create or activate a role before creating this login account.</div>}
        </section>}
        {message && <div className={message.includes('saved') || message.includes('deleted') || message.includes('login access') ? 'success-banner' : 'error-banner'}>{message}</div>}
        {peopleRegistration && <p className="people-registration-required-note"><BadgeCheck aria-hidden="true" /><span><b>*</b> {moduleKey === 'employee' ? 'Full Name is required.' : 'First Name is required. Middle Name and Last Name are optional.'}{moduleKey === 'employee' && employeeCreateLogin ? ' A valid email is also required for login access.' : ''}</span></p>}
        <div className={`form-actions${itemOrProduct ? ' item-registration-actions' : peopleRegistration ? ' people-registration-actions' : ''}`}>
          {itemOrProduct && <p className="item-registration-required-note"><BadgeCheck aria-hidden="true" /><span><b>*</b> Fields marked with an asterisk are required.</span></p>}
          {itemOrProduct ? <div className="item-registration-action-buttons">
            <button type="button" onClick={() => { setEditing(null); setMainTab('Window'); setMessage(''); }}><ArrowLeft aria-hidden="true" />Cancel</button>
            <button type="submit" className="primary" disabled={masterSaving || employeeSaving || (editing?.id ? !workflow.edit : !workflow.create)}>
              <Save aria-hidden="true" />{editing?.id ? 'Save Changes' : `Save ${definition.title}`}
            </button>
          </div> : <>
            <button type="button" onClick={() => { setEditing(null); setMainTab('Window'); setMessage(''); }}>Cancel</button>
            <button type="submit" className="primary" disabled={masterSaving || employeeSaving || (editing?.id ? !workflow.edit : !workflow.create)}>{editing?.id ? 'Save Changes' : 'Save'}</button>
          </>}
        </div>
      </form>}
      {subTab === 'Address' && <form className="library-form" onSubmit={saveRecord}><div className="form-grid">
        {renderField('email', 'Email Address', 'email')}
        {renderField('poBox', 'P.O. Box')}
        {renderField('mobilePhone', 'Mobile Phone', 'tel')}
        {renderField('officePhone', 'Office Phone', 'tel')}
        {renderField('country', 'Country', 'select', ['Ethiopia', 'Kenya', 'Djibouti', 'Sudan', 'Other'])}
        {renderField('region', 'Region')}
        {renderField('city', 'City')}
        {renderField('subCity', 'Sub-City')}
        {renderField('woreda', 'Woreda')}
        {renderField('houseNumber', 'House Number')}
        {renderField('address', 'Additional Address', 'textarea')}
      </div><div className="form-actions"><button type="button" onClick={() => setEditing(null)}>Cancel</button><button type="submit" className="primary" disabled={employeeSaving || !workflow.edit}>Save Address</button></div></form>}
      {subTab === 'Bank' && <form className="library-form" onSubmit={saveRecord}><div className="form-grid">
        {renderField('bankName', 'Bank Name', 'select', ['Commercial Bank of Ethiopia', 'Awash Bank', 'Dashen Bank', 'Bank of Abyssinia', 'Wegagen Bank', 'United Bank', 'Nib International Bank', 'Cooperative Bank of Oromia', 'Oromia Bank', 'Zemen Bank', 'Bunna Bank', 'Berhan Bank', 'Hibret Bank', 'Enat Bank', 'Amhara Bank', 'Siinqee Bank', 'Goh Betoch Bank', 'Other'])}
        {renderField('accountHolder', 'Account Holder Name')}
        {renderField('accountNumber', 'Account Number')}
        {renderField('branchName', 'Branch Name')}
        {renderField('branchCode', 'Branch Code')}
        {renderField('accountType', 'Account Type', 'select', ['Savings', 'Current', 'Foreign Currency', 'Other'])}
        {renderField('currency', 'Currency', 'select', ['ETB', 'USD', 'EUR', 'GBP'])}
        {renderField('bankRemark', 'Remark', 'textarea')}
      </div><div className="form-actions"><button type="button" onClick={() => setEditing(null)}>Cancel</button><button type="submit" className="primary" disabled={employeeSaving || !workflow.edit}>Save Bank Details</button></div></form>}
      {subTab === 'Balance' && <div className="beginning-balance">
        <div className="library-toolbar balance-toolbar balance-maintenance-toolbar">
          <button type="button" className="primary" disabled={!workflow.create || !records.length || !storeOptions.length} onClick={openNewBalance}>New</button>
          <button type="button" disabled={!selectedBalance || !workflow.edit} onClick={openSelectedBalance}>Edit</button>
          <button type="button" className="danger" disabled={!selectedBalance || !workflow.delete} onClick={removeBalance}>Delete</button>
          <button type="button" onClick={() => {
            setBalanceForm(null);
            setSelectedBalanceId('');
            setRefreshVersion(version => version + 1);
            setMessage('Opening balances refreshed.');
          }}>Refresh</button>
        </div>
        {!records.length && <div className="empty balance-notice">Register an {definition.title.toLowerCase()} before entering opening balances.</div>}
        {!storeOptions.length && <div className="empty balance-notice">Add an active store in Miscellaneous before entering opening balances.</div>}
        {balanceForm && <form className="library-form balance-entry-form" onSubmit={saveBalance}>
          <div className="form-grid">
            <label>{definition.title}
              <select name="itemId" required value={balanceForm.itemId || ''} onChange={event => setBalanceForm({ ...balanceForm, itemId: event.target.value })}>
                <option value="">Select {definition.title.toLowerCase()}...</option>
                {records.map(item => <option key={item.id} value={item.id}>{item.code ? `${item.code} — ` : ''}{item.name || item.code}</option>)}
              </select>
            </label>
            <label>Store / Warehouse
              <select name="storeId" required value={balanceForm.storeId || ''} onChange={event => setBalanceForm({ ...balanceForm, storeId: event.target.value })}>
                <option value="">Select a store...</option>
                {storeOptions.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}
                {balanceForm.storeId && !storeOptions.some(store => store.id === balanceForm.storeId) && <option value={balanceForm.storeId}>{balanceForm.storeName || balanceForm.storeId}</option>}
              </select>
            </label>
            <label>Beginning Quantity<input name="beginningQuantity" type="number" min="0" step="any" required value={balanceForm.beginningQuantity ?? ''} onChange={event => setBalanceForm({ ...balanceForm, beginningQuantity: event.target.value })} /></label>
            <label>Unit Cost<input name="unitCost" type="number" min="0" step="any" required value={balanceForm.unitCost ?? ''} onChange={event => setBalanceForm({ ...balanceForm, unitCost: event.target.value })} /></label>
            <label>Total Cost<input value={(Number(balanceForm.beginningQuantity || 0) * Number(balanceForm.unitCost || 0)).toFixed(2)} readOnly /></label>
            <label>Remark<textarea name="remark" value={balanceForm.remark || ''} onChange={event => setBalanceForm({ ...balanceForm, remark: event.target.value })} /></label>
          </div>
          {message && <div className={message.includes('successfully') ? 'success-banner' : 'error-banner'} role="status">{message}</div>}
          <div className="form-actions">
            <button type="button" onClick={() => { setBalanceForm(null); setMessage(''); }}>Cancel</button>
            <button type="submit" className="primary" disabled={balanceForm.id ? !workflow.edit : !workflow.create}>{balanceForm.id ? 'Save Changes' : 'Save Opening Balance'}</button>
          </div>
        </form>}
        {message && !balanceForm && <div className={message.includes('successfully') || message.includes('refreshed') ? 'success-banner' : 'error-banner'} role="status">{message}</div>}
        <div className="balance-summary" aria-live="polite">
          <div><span>Total Beginning Quantity</span><strong>{visibleBalanceRows.reduce((total, row) => total + Number(row.beginningQuantity ?? row.quantity ?? 0), 0).toLocaleString()}</strong></div>
          <div><span>Total Beginning Value</span><strong>{visibleBalanceRows.reduce((total, row) => total + Number(row.totalBeginningValue ?? row.totalCost ?? (Number(row.beginningQuantity ?? row.quantity ?? 0) * Number(row.unitCost || 0))), 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></div>
        </div>
        <div className="filter-bar balance-filters">
          <input aria-label="Search opening balances" placeholder="Search item, store or remark..." value={balanceSearch} onChange={event => { setBalanceSearch(event.target.value); setSelectedBalanceId(''); }} />
          <select aria-label="Filter by store" value={balanceStoreFilter} onChange={event => { setBalanceStoreFilter(event.target.value); setSelectedBalanceId(''); }}>
            <option value="">All stores</option>
            {storeOptions.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}
          </select>
        </div>
        <div className="table-wrap balance-table-wrap"><table><thead><tr><th>No.</th><th>{definition.title}</th><th>Store</th><th>Beginning Quantity</th><th>Unit Cost</th><th>Total Cost</th><th>Remark</th></tr></thead><tbody>
          {visibleBalanceRows.map((row, index) => {
            const item = balanceItemFor(row);
            const store = balanceStoreFor(row);
            const quantity = Number(row.beginningQuantity ?? row.quantity ?? 0);
            return <tr key={row.id} className={selectedBalanceId === row.id ? 'is-selected' : ''} aria-selected={selectedBalanceId === row.id} tabIndex={0} onClick={() => setSelectedBalanceId(row.id)} onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedBalanceId(row.id); }
            }}>
            <td>{index + 1}</td><td>{item ? `${item.code ? `${item.code} — ` : ''}${item.name || item.code}` : row.item}</td>
            <td>{store?.name || row.store || '—'}</td>
            <td>{quantity.toLocaleString(undefined, { maximumFractionDigits: 4 })}</td>
            <td>{Number(row.unitCost || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            <td>{Number(row.totalCost ?? row.totalBeginningValue ?? quantity * Number(row.unitCost || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            <td>{row.remark || row.description || '—'}</td>
          </tr>;
          })}
        </tbody></table>{!visibleBalanceRows.length && <div className="empty">No opening balances match the selected filters.</div>}</div>
      </div>}
      {(subTab === 'Attachment' || subTab === 'Attached Documents') && <><div className="library-toolbar"><input ref={fileInput} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={handleAttachment} /><button className="primary" disabled={!workflow.create} onClick={() => fileInput.current?.click()}>+ Add Attachments</button></div><div className="table-wrap"><table><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Upload Date</th><th>Actions</th></tr></thead><tbody>{attachments.map(file => <tr key={file.id}><td>{file.name}</td><td>{file.type}</td><td>{Math.max(1, Math.round(file.size / 1024))} KB</td><td>{file.uploadDate}</td><td><button onClick={() => downloadAttachment(file)}>Download / Preview</button><button className="danger" disabled={!workflow.delete} onClick={() => { const next = attachments.filter(row => row.id !== file.id); setAttachments(next); persistModule({ attachments: next }); }}>Delete</button></td></tr>)}</tbody></table>{!attachments.length && <div className="empty">No attachments uploaded</div>}</div></>}
      {subTab === 'Career' && <CareerSection />}
    </section>;
  };

  const openEditRecord = (record) => {
    if (!workflow.edit) { setMessage('You do not have permission to edit records.'); return; }
    const selectedStore = findStoreByIdentity(data.stores || [], record.storeId);
    const nextEditing = selectedStore
      ? { ...record, storeId: selectedStore.id || selectedStore.code || selectedStore.name }
      : { ...record };
    if (moduleKey === 'employee') {
      const category = getCategoryBySelection(record);
      if (category) {
        Object.assign(nextEditing, {
          categoryId: category.id,
          categoryCode: category.code || '',
          categoryName: category.name || '',
          category: category.name || ''
        });
      }
    }
    setEditing(nextEditing);
    setBeginningBalance({ quantity: '', unitCost: '' });
    setPartyType(record.partyType || 'Personal');
    setSubTab('General');
    setViewingRecord(null);
    setMainTab('Entry');
  };
  const showSelectedRecord = () => {
    setShowGrid(true);
    if (!selectedRecord) {
      setMessage(`Select a ${definition.title.toLowerCase()} record to view its details.`);
      return;
    }
    setViewingRecord(selectedRecord);
    setMessage('');
  };
  const refreshDocument = () => {
    if (isMasterModule) {
      setRefreshVersion(version => version + 1);
      setMessage(`${definition.title} list refreshed.`);
      return;
    }
    if (moduleKey === 'employee') {
      setRefreshVersion(version => version + 1);
      setMessage(`${definition.title} list refreshed.`);
      return;
    }
    const latestRecords = getData()[definition.section] || [];
    setSelectedRecord(current => current ? latestRecords.find(row => row.id === current.id) || null : null);
    setViewingRecord(current => current ? latestRecords.find(row => row.id === current.id) || null : null);
    setRefreshVersion(version => version + 1);
    setMessage(`${definition.title} document refreshed.`);
  };
  const renderDocument = () => <section className="library-section">
    {(masterLoading || employeeLoading) && <div className="page-loading" role="status">Loading {definition.title.toLowerCase()} records...</div>}
    {(masterError || employeeError) && <div className="error-banner" role="alert">{masterError || employeeError}</div>}
    <div className="document-toolbar">
      <div className="document-actions">
        <button type="button" className="document-action document-new" disabled={!workflow.create} onClick={openNewRecord}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg><span>NEW</span>
        </button>
        <button type="button" className="document-action" onClick={showSelectedRecord}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z" /><circle cx="12" cy="12" r="2.5" /></svg><span>SHOW</span>
        </button>
        <button type="button" className="document-action" onClick={refreshDocument}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4.6 9a7.5 7.5 0 0 1 12.7-2L20 12M4 17v-5h5m10.4 3a7.5 7.5 0 0 1-12.7 2L4 12" /></svg><span>REFRESH</span>
        </button>
        {(workflow.export || workflow.print) && <details className="export-menu">
          <summary className="document-action">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9Z" /><path d="M13 3v7h7M12 12v6m-3-3 3 3 3-3" /></svg><span>EXPORT</span><span className="export-caret">▾</span>
          </summary>
          <div className="export-options">
            {workflow.export && <><button type="button" onClick={event => { exportDocument('csv'); event.currentTarget.closest('details')?.removeAttribute('open'); }}>CSV (.csv)</button>
            <button type="button" onClick={event => { exportDocument('xlsx'); event.currentTarget.closest('details')?.removeAttribute('open'); }}>Excel (.xlsx)</button>
            <button type="button" onClick={event => { exportDocument('pdf'); event.currentTarget.closest('details')?.removeAttribute('open'); }}>PDF (.pdf)</button></>}
            {workflow.print && <button type="button" onClick={event => { exportDocument('print'); event.currentTarget.closest('details')?.removeAttribute('open'); }}>Print</button>}
          </div>
        </details>}
      </div>
      <div className="document-filters">
        <select aria-label="Search field" value={searchField} onChange={event => setSearchField(event.target.value)}>
          {columns.map(column => <option key={column.key} value={column.key}>{column.label}</option>)}
        </select>
        <input aria-label={`Search ${definition.title.toLowerCase()} records`} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder={`Search ${definition.title.toLowerCase()} records...`} />
        <select aria-label="Filter by state" value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setPage(1); }}>
          <option value="">All states</option><option>Active</option><option>Inactive</option>
        </select>
      </div>
    </div>
    {showGrid && <div className="table-wrap document-grid-wrap"><table className="document-grid">
      <thead><tr>
        {columns.filter(column => fieldFormats[column.key]?.visible !== false).map(column => <th key={column.key} style={fieldFormats[column.key]?.width ? { width: `${fieldFormats[column.key].width}px` } : undefined}>
          <button type="button" className="document-sort" onClick={() => { setSortKey(column.key); setSortDir(sortKey === column.key && sortDir === 'asc' ? 'desc' : 'asc'); setPage(1); }}>
            {column.label}{sortKey === column.key && <span aria-hidden="true">{sortDir === 'asc' ? ' ↑' : ' ↓'}</span>}
          </button>
        </th>)}
        <th>Actions</th>
      </tr></thead>
      <tbody>{visibleRows.map(row => {
        const rowKey = row.id || row.code;
        const isSelected = selectedRecord?.id === row.id;
        return <tr key={rowKey} className={isSelected ? 'document-row is-selected' : 'document-row'} aria-selected={isSelected} tabIndex={0}
          onClick={() => setSelectedRecord(row)}
          onDoubleClick={() => { setSelectedRecord(row); setViewingRecord(row); setMessage(''); }}
          onKeyDown={event => {
            if (event.target !== event.currentTarget) return;
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedRecord(row); }
          }}>
          {columns.filter(column => fieldFormats[column.key]?.visible !== false).map(column => {
            const value = getColumnValue(row, column.key);
            return <td key={column.key} style={fieldFormats[column.key]?.align ? { textAlign: fieldFormats[column.key].align } : undefined}>
              {column.key === 'state'
                ? <span className={`library-state ${String(value).toLowerCase()}`}>{value || '—'}</span>
                : value || '—'}
            </td>;
          })}
          <td className="document-row-actions">
            <button type="button" onClick={event => { event.stopPropagation(); setSelectedRecord(row); setViewingRecord(row); setMessage(''); }}>View</button>
            <button type="button" disabled={!workflow.edit} onClick={event => { event.stopPropagation(); openEditRecord(row); }}>Edit</button>
            {moduleKey === 'employee' && String(row.state || row.status).toLowerCase() !== 'inactive' && (row.loginAccountLinked
              ? <button type="button" disabled={!workflow.edit || employeeSaving || employeeLoginSaving} onClick={event => { event.stopPropagation(); restoreEmployeeLogin(row); }}>Restore Login</button>
              : <button type="button" disabled={!workflow.edit || employeeSaving || employeeLoginSaving} onClick={event => { event.stopPropagation(); openEmployeeLoginForm(row); }}>Create Login</button>)}
            <button type="button" className="danger" disabled={(isMasterModule || moduleKey === 'employee' ? !workflow.edit : !workflow.delete) || masterSaving || employeeSaving} onClick={event => { event.stopPropagation(); deleteRecord(row); }}>
              {(isMasterModule || moduleKey === 'employee') && String(row.state || row.status).toLowerCase() === 'inactive'
                ? 'Activate'
                : isMasterModule || moduleKey === 'employee' ? 'Deactivate' : 'Delete'}
            </button>
          </td>
        </tr>;
      })}</tbody>
    </table>{!visibleRows.length && !masterLoading && !employeeLoading && !masterError && !employeeError && <div className="empty">No {definition.title.toLowerCase()} records found</div>}</div>}
    {showGrid && <div className="document-grid-footer"><span>{isMasterModule ? masterTotal : moduleKey === 'employee' ? employeeTotal : documentRows.length} {definition.title.toLowerCase()} record{(isMasterModule ? masterTotal : moduleKey === 'employee' ? employeeTotal : documentRows.length) === 1 ? '' : 's'}</span>
      <div className="pagination"><button disabled={safePage === 1} onClick={() => setPage(safePage - 1)}>Previous</button><span>Page {safePage} of {pageCount}</span><button disabled={safePage === pageCount} onClick={() => setPage(safePage + 1)}>Next</button></div>
    </div>}
  </section>;

  const saveProperty = async event => {
    event.preventDefault();
    if (!workflow.configure || moduleSettingsSaving) return;
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    const categoryDepth = Number(form.categoryDepth);
    if (!Number.isInteger(categoryDepth) || categoryDepth < 1) {
      setMessage('Category Depth must be a positive whole number.');
      return;
    }
    await persistModule({
      property: {
        ...property,
        ...form,
        categoryDepth,
        allowDuplicateName: form.allowDuplicateName === 'on'
      }
    }, 'Property configuration saved successfully.');
  };
  const renderProperty = () => moduleSettingsLoading
    ? <div className="page-loading" role="status">Loading saved {definition.title.toLowerCase()} settings...</div>
    : moduleSettingsError
      ? <div className="error-banner" role="alert">{moduleSettingsError}<button type="button" onClick={() => setModuleSettingsRequest(request => request + 1)}>Retry</button></div>
      : <form key={`${moduleKey}-${remoteModuleSetting?.updated_at || 'loaded'}`} className="library-form" onSubmit={saveProperty}><div className="form-grid">
        <label>Allow Duplicate Name<select name="allowDuplicateName" defaultValue={property.allowDuplicateName ? 'on' : 'off'}><option value="off">Disabled</option><option value="on">Enabled</option></select></label>
        {renderField('categoryDepth', 'Category Depth', 'number', [], undefined, property.categoryDepth)}
        {renderField('defaultState', 'Default Object State', 'select', ['Active', 'Inactive'], undefined, property.defaultState)}
        {renderField('defaultTax', 'Default Tax', 'select', ['VAT 15%', 'Zero Rated', 'Exempt', 'No Tax'], undefined, property.defaultTax)}
        {renderField('maintainCase', 'Maintain Case', 'select', ['Original', 'Uppercase', 'Lowercase'], undefined, property.maintainCase)}
        {renderField('defaultDocument', 'Default Document', 'text', [], undefined, property.defaultDocument)}
        {renderField('defaultUOM', 'Default UOM', 'select', ['Piece', 'Box', 'Kg', 'Litre', 'Meter', 'Hour', 'Service'], undefined, property.defaultUOM)}
        {renderField('requiredFields', 'Required Fields', 'text', [], undefined, property.requiredFields)}
      </div><div className="form-actions">
        <button type="button" disabled={!workflow.configure || moduleSettingsSaving} onClick={() => persistModule({ property: { allowDuplicateName: false, categoryDepth: 3, defaultState: 'Active', defaultTax: 'VAT 15%', maintainCase: 'Original', defaultDocument: 'Standard', defaultUOM: 'Piece', requiredFields: 'Name, Category, State' } }, 'Property settings reset successfully.')}>Reset to Default</button>
        <button className="primary" disabled={!workflow.configure || moduleSettingsSaving}>{moduleSettingsSaving ? 'Saving...' : 'Save'}</button>
      </div></form>;

  const renderCategory = () => moduleSettingsLoading
    ? <div className="page-loading" role="status">Loading saved {definition.title.toLowerCase()} categories...</div>
    : moduleSettingsError
      ? <div className="error-banner" role="alert">{moduleSettingsError}<button type="button" onClick={() => setModuleSettingsRequest(request => request + 1)}>Retry</button></div>
      : <CategoryManager
        moduleKey={moduleKey}
        categories={categories}
        onChange={next => persistModule({ categories: next }, 'Categories saved successfully.')}
        disabled={!workflow.configure || moduleSettingsSaving}
        saving={moduleSettingsSaving}
      />;

  const isItemProductEntry = ['item', 'product'].includes(moduleKey) && mainTab === 'Entry';
  return <div className="system-library">
    <div className={`page-heading${isItemProductEntry ? ' item-registration-page-heading' : ''}`}>
      {isItemProductEntry ? <div className="item-registration-page-title">
        <Package aria-hidden="true" />
        <div><h1>Item / Product Registration</h1><p>Add a new {definition.title.toLowerCase()} to your inventory</p></div>
      </div> : <div><p>Business Libraries / {definition.title}</p><h1>{mainTab === 'Entry' ? `${editing?.id ? 'Edit' : 'New'} ${definition.title}` : mainTab === 'Window' ? definition.title : `${definition.title} ${mainTab}`}</h1></div>}
      {mainTab === 'Entry' && <button type="button" className="document-back-button" onClick={() => { setEditing(null); setMainTab('Window'); }}>
        {isItemProductEntry && <ArrowLeft aria-hidden="true" />}Back to Window
      </button>}
    </div>
    {message && mainTab !== 'Entry' && <div className={message.includes('successfully') || message.includes('refreshed') ? 'success-banner' : 'error-banner'} role="status">{message}</div>}
    {mainTab !== 'Entry' && <nav className="library-tabs" aria-label={`${definition.title} window sections`}>
      <button className={mainTab === 'Window' ? 'active' : ''} onClick={() => setMainTab('Window')}>{definition.title}</button>
      {visibleTabs.map(tab => <button key={tab} className={mainTab === tab ? 'active' : ''} onClick={() => setMainTab(tab)}>{tab}</button>)}
    </nav>}
    {mainTab === 'Entry' && renderEntryForm()}
    {mainTab === 'Window' && renderDocument()}
    {mainTab === 'Property' && renderProperty()}
    {mainTab === 'Category' && renderCategory()}
    {employeeLoginTarget && <div className="modal-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) closeEmployeeLoginForm();
    }}>
      <form className="modal access-management-modal" autoComplete="off" onSubmit={submitEmployeeLogin} role="dialog" aria-modal="true" aria-labelledby="employee-login-title">
        <div className="modal-head">
          <div><h2 id="employee-login-title">Create Employee Login</h2><p>{employeeLoginTarget.name || employeeLoginTarget.fullName || employeeLoginTarget.code}</p></div>
          <button type="button" aria-label="Close employee login form" disabled={employeeLoginSaving} onClick={closeEmployeeLoginForm}>×</button>
        </div>
        {employeeLoginError && <div className="error-banner" role="alert">{employeeLoginError}</div>}
        {employeeAccountOptionsError && <div className="error-banner" role="alert">{employeeAccountOptionsError}<button type="button" disabled={employeeLoginSaving} onClick={() => setEmployeeAccountOptionsRequest(request => request + 1)}>Retry</button></div>}
        {employeeAccountOptionsLoading && <div className="page-loading" role="status">Loading company roles, branches, and departments...</div>}
        <div className="form-grid">
          <label>Username<input required minLength={3} autoComplete="off" value={employeeLoginForm.username} onChange={event => setEmployeeLoginForm(current => ({ ...current, username: event.target.value }))} /></label>
          <label>Email<input required type="email" autoComplete="off" value={employeeLoginForm.email} onChange={event => setEmployeeLoginForm(current => ({ ...current, email: event.target.value }))} /></label>
          <label>Initial password<input required type="password" minLength={12} autoComplete="new-password" value={employeeLoginForm.password} onChange={event => setEmployeeLoginForm(current => ({ ...current, password: event.target.value }))} /><small>12+ characters with uppercase, lowercase, a number, and a symbol.</small></label>
          <label>Branch<select value={employeeLoginForm.branchId} onChange={event => setEmployeeLoginForm(current => ({ ...current, branchId: event.target.value }))}><option value="">No branch</option>{employeeAccountOptions.branches.map(branch => <option key={branch.id} value={branch.id} disabled={branch.status !== 'ACTIVE'}>{branch.branch_name}{branch.status !== 'ACTIVE' ? ' (Inactive)' : ''}</option>)}</select></label>
          <label>Department<select value={employeeLoginForm.departmentId} onChange={event => setEmployeeLoginForm(current => ({ ...current, departmentId: event.target.value }))}><option value="">No department</option>{employeeAccountOptions.departments.map(department => <option key={department.id} value={department.id} disabled={department.status !== 'ACTIVE'}>{department.department_name}{department.status !== 'ACTIVE' ? ' (Inactive)' : ''}</option>)}</select></label>
        </div>
        <fieldset disabled={employeeAccountOptionsLoading || employeeLoginSaving}>
          <legend>Assign at least one active company role</legend>
          <div className="access-role-choices">
            {employeeAccountOptions.roles.map(role => <label key={role.id}>
              <input
                type="checkbox"
                checked={employeeLoginForm.roleIds.includes(role.id)}
                onChange={event => setEmployeeLoginForm(current => ({
                  ...current,
                  roleIds: event.target.checked
                    ? [...current.roleIds, role.id]
                    : current.roleIds.filter(roleId => roleId !== role.id)
                }))}
              />
              {role.role_name}
            </label>)}
          </div>
          {!employeeAccountOptionsLoading && !employeeAccountOptions.roles.length && <p className="settings-help">No active company roles are available. Create or activate a role first.</p>}
        </fieldset>
        <p className="settings-help">The password is not displayed again after creation. Give the employee their company CVC, username, and initial password securely.</p>
        <div className="form-actions">
          <button type="button" disabled={employeeLoginSaving} onClick={closeEmployeeLoginForm}>Cancel</button>
          <button className="primary" disabled={employeeLoginSaving || employeeAccountOptionsLoading || !!employeeAccountOptionsError || !employeeAccountOptions.roles.length}>
            {employeeLoginSaving ? 'Creating login...' : 'Create Login'}
          </button>
        </div>
      </form>
    </div>}
    {viewingRecord && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setViewingRecord(null); }}>
      <section className="modal wide library-record-modal" role="dialog" aria-modal="true" aria-labelledby="library-record-title">
        <div className="modal-head"><div><h2 id="library-record-title">{definition.title} Details</h2><p>{viewingRecord.code || viewingRecord.id}</p></div><button type="button" aria-label="Close record details" onClick={() => setViewingRecord(null)}>×</button></div>
        <dl className="library-record-details">{Object.entries(viewingRecord).filter(([key, value]) => key !== 'id' && value !== '' && value != null && typeof value !== 'object').map(([key, value]) => (
          <div key={key}><dt>{key.replace(/([A-Z])/g, ' $1').replace(/^./, character => character.toUpperCase())}</dt><dd>{String(value)}</dd></div>
        ))}</dl>
        <div className="form-actions"><button type="button" onClick={() => setViewingRecord(null)}>Close</button><button type="button" className="primary" disabled={!workflow.edit} onClick={() => openEditRecord(viewingRecord)}>Edit Record</button></div>
      </section>
    </div>}
  </div>;
}

function CategoryManager({ moduleKey, categories, onChange, disabled, saving }) {
  const [form, setForm] = useState({ code: '', name: '', parent: '', description: '', state: 'Active' });
  const [editingId, setEditingId] = useState('');
  const save = async event => {
    event.preventDefault();
    if (disabled || !form.name.trim()) return;
    const row = { ...form, name: form.name.trim(), id: editingId || generateBusinessId(`${moduleKey.toUpperCase()}-CAT`, `${moduleKey}Categories`), createdDate: new Date().toISOString().slice(0, 10) };
    const next = editingId ? categories.map(category => category.id === editingId ? row : category) : [row, ...categories];
    if (!await onChange(next)) return;
    setForm({ code: '', name: '', parent: '', description: '', state: 'Active' });
    setEditingId('');
  };
  return <section className="library-section category-manager"><form className="library-form category-manager-form" onSubmit={save}><div className="form-grid category-form-grid">
    <label>Category Code<input disabled={disabled} value={form.code} onChange={event => setForm({ ...form, code: event.target.value })} /></label>
    <label>Category Name<input disabled={disabled} required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
    <label>Parent Category<select disabled={disabled} value={form.parent} onChange={event => setForm({ ...form, parent: event.target.value })}><option value="">No parent</option>{categories.map(category => <option key={category.id} value={category.name}>{category.name}</option>)}</select></label>
    <label>State<select disabled={disabled} value={form.state} onChange={event => setForm({ ...form, state: event.target.value })}><option>Active</option><option>Inactive</option></select></label>
    <label>Description<textarea disabled={disabled} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></label>
  </div><div className="form-actions"><button type="button" disabled={disabled} onClick={() => { setEditingId(''); setForm({ code: '', name: '', parent: '', description: '', state: 'Active' }); }}>Clear</button><button className="primary" disabled={disabled}>{saving ? 'Saving...' : editingId ? 'Update Category' : 'Add Category'}</button></div></form>
  <div className="table-wrap"><table><thead><tr><th>Code</th><th>Name</th><th>Parent</th><th>Description</th><th>State</th><th>Created Date</th><th>Actions</th></tr></thead><tbody>{categories.map(category => <tr key={category.id}><td>{category.code}</td><td>{category.parent ? `— ${category.name}` : category.name}</td><td>{category.parent || '-'}</td><td>{category.description}</td><td>{category.state}</td><td>{category.createdDate}</td><td><button type="button" disabled={disabled} onClick={() => { setEditingId(category.id); setForm(category); }}>Edit</button><button type="button" className="danger" disabled={disabled} onClick={() => onChange(categories.filter(row => row.id !== category.id))}>Delete</button></td></tr>)}</tbody></table></div></section>;
}

function CareerSection() {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ section: 'Education', organization: '', field: '', level: '', startDate: '', endDate: '', award: '', notes: '' });
  const save = event => { event.preventDefault(); setRows([...rows, { id: generateReferenceNumber('CAR'), ...form }]); setForm({ section: 'Education', organization: '', field: '', level: '', startDate: '', endDate: '', award: '', notes: '' }); };
  return <section><form className="library-form" onSubmit={save}><div className="form-grid">
    {['Education', 'Work Experience', 'Short-Term Training', 'Volunteer Experience'].map(section => <button type="button" key={section} className={form.section === section ? 'primary' : ''} onClick={() => setForm({ ...form, section })}>{section}</button>)}
    <label>Organization / Institution<input required value={form.organization} onChange={event => setForm({ ...form, organization: event.target.value })} /></label>
    <label>Field / Department<input value={form.field} onChange={event => setForm({ ...form, field: event.target.value })} /></label>
    <label>Level / Position<input value={form.level} onChange={event => setForm({ ...form, level: event.target.value })} /></label>
    <label>Start Date<input type="date" value={form.startDate} onChange={event => setForm({ ...form, startDate: event.target.value })} /></label>
    <label>End Date<input type="date" value={form.endDate} onChange={event => setForm({ ...form, endDate: event.target.value })} /></label>
    <label>Award / Certificate<input value={form.award} onChange={event => setForm({ ...form, award: event.target.value })} /></label>
    <label>Notes<textarea value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })} /></label>
  </div><div className="form-actions"><button className="primary">Add Career Record</button></div></form><div className="table-wrap"><table><thead><tr><th>Section</th><th>Organization</th><th>Field / Department</th><th>Level / Position</th><th>Start</th><th>End</th><th>Award</th><th>Actions</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td>{row.section}</td><td>{row.organization}</td><td>{row.field}</td><td>{row.level}</td><td>{row.startDate}</td><td>{row.endDate}</td><td>{row.award}</td><td><button className="danger" onClick={() => setRows(rows.filter(record => record.id !== row.id))}>Delete</button></td></tr>)}</tbody></table>{!rows.length && <div className="empty">No career records</div>}</div></section>;
}
